// Pure swarm-queue logic, shared by the local queue (lib.js + hook.js, one machine) and the shared queue
// (queue-server/worker.js, every machine), so both behave the same. No fs, no process: liveness comes in as
// opts.alive(pid, event), capacity as opts.cap.
'use strict';

const RESERVE_MS = 60e3; // a granted dispatch holds a slot this long while waiting for its agent_start
const STALE_MS = 6 * 3600e3; // a task still "running" after 6h without its stop event is shown as lost

const baseType = (t) => String(t || '').split(':').pop();

// Total capacity of a role (sum over its slots), or 0 if the type is not in the roster (never queued).
function capacityOf(type, R) {
  const r = R.find((x) => x.type === baseType(type));
  return r ? r.slots.length * (r.capacity || 1) : 0;
}

// Per sid: ts of its last session_end, and of its last lead_start/lead_stop. A sid can come back after
// session_end (`claude --resume` keeps the id), so only entities created before that end are ended.
function sidMarks(events) {
  const lastEnd = new Map(), lastLead = new Map();
  for (const e of events) {
    if (e.ev === 'session_end') lastEnd.set(e.sid, Math.max(lastEnd.get(e.sid) || 0, e.ts));
    else if (e.ev === 'lead_start' || e.ev === 'lead_stop') lastLead.set(e.sid, Math.max(lastLead.get(e.sid) || 0, e.ts));
  }
  return { lastEnd, lastLead };
}

// Pair an agent_start with its dispatch (FIFO per sid|type). Dispatches the user denied never get an
// agent_start; skip such heads (older than RESERVE_MS) when a newer dispatch is waiting behind them.
function takeDispatch(q, ts) {
  if (!q) return undefined;
  while (q.length > 1 && ts - q[0].ts > RESERVE_MS) q.shift();
  return q.shift();
}

// Busy count and still-waiting queue entries for one role, from the event log.
// opts: cap, alive(pid, e) (default: alive), maxWaitMs, staleMs (ms, or a function of the running event).
function queueState(type, events, now, { cap = 0, alive = () => true, maxWaitMs, staleMs = STALE_MS } = {}) {
  type = baseType(type);
  const staleOf = typeof staleMs === 'function' ? staleMs : () => staleMs;
  const { lastEnd, lastLead } = sidMarks(events);
  // gone: its session ended after it was created, or its Claude Code process (cpid) died
  const gone = (e) => e.ts < (lastEnd.get(e.sid) || 0) || !alive(e.cpid, e);
  const seenQueued = new Set();
  const running = new Map(); // aid -> agent_start
  const started = new Set(); // aids seen starting
  const pending = new Map(); // sid -> [dispatch]
  const settled = new Set(); // tuids that got a dispatch or queue_timeout
  const queued = [];
  for (const e of events) {
    if ((e.ev === 'dispatch' || e.ev === 'queue_timeout') && e.tuid) settled.add(e.tuid);
    if (e.type !== type) continue;
    if (e.ev === 'dispatch') {
      if (!pending.has(e.sid)) pending.set(e.sid, []);
      pending.get(e.sid).push(e);
    } else if (e.ev === 'denied') { // refused by the permission check after its dispatch: frees that reservation
      const q = pending.get(e.sid);
      if (q) pending.set(e.sid, q.filter((d) => d.tuid !== e.tuid));
    } else if (e.ev === 'agent_start') {
      // an agent resumed after its stop (SendMessage, its background work finished) has no dispatch of its own:
      // it counts as running again, but must not take the reservation of another call
      if (!started.has(e.aid)) { started.add(e.aid); takeDispatch(pending.get(e.sid), e.ts); }
      running.set(e.aid, e);
    } else if (e.ev === 'agent_stop') running.delete(e.aid);
    else if (e.ev === 'queued' && e.tuid && !seenQueued.has(e.tuid)) { seenQueued.add(e.tuid); queued.push(e); }
  }
  const holding = [...running.values()].filter((e) => !gone(e) && now - e.ts < staleOf(e));
  let busy = holding.length;
  for (const list of pending.values()) busy += list.filter((d) => !gone(d) && now - d.ts < RESERVE_MS).length;
  // a later lead_start/lead_stop from the same sid means its blocked call was cancelled (Esc)
  const waiting = queued.filter((q) => !settled.has(q.tuid) && !gone(q) && q.ts >= (lastLead.get(q.sid) || 0)
    && now - q.ts < maxWaitMs && alive(q.pid, q));
  // running: the agents holding slots, so a denied call can name them (a stuck one is only freed by stopping it)
  return { type, busy, cap, waiting, running: holding.map(({ aid, sid, ts, tp }) => ({ aid, sid, ts, tp })) };
}

// One admit step for call `ev` ({sid, tuid, type}): 'cancelled' (the user pressed Esc and started a new turn
// after it queued), 'go' (a slot is free for it), 'deny' (waited past maxWaitMs since t0), or 'wait'.
// opts as queueState, plus queuedTs (when this call queued, 0 = not yet) and t0 (when it started waiting).
function admitStep(ev, events, now, opts) {
  const { cap, queuedTs = 0 } = opts;
  if (queuedTs && events.some((e) => e.sid === ev.sid && (e.ev === 'lead_start' || e.ev === 'lead_stop') && e.ts >= queuedTs)) return { action: 'cancelled' };
  const st = queueState(ev.type, events, now, opts);
  // FIFO: older waiters keep their claim on free slots
  const ahead = st.waiting.filter((q) => q.tuid !== ev.tuid && (!queuedTs || q.ts < queuedTs || (q.ts === queuedTs && q.tuid < ev.tuid))).length;
  if (st.busy + ahead < cap) return { action: 'go', busy: st.busy, ahead };
  const t0 = opts.t0 || queuedTs || now;
  return { action: now - t0 >= opts.maxWaitMs ? 'deny' : 'wait', busy: st.busy, ahead };
}

const denyMessage = (cap, type, waitedMs) =>
  `Swarm queue: all ${cap} ${baseType(type)} agents are busy; waited ${Math.round(waitedMs / 60e3)} min. Try again later or reduce parallel work.`;

module.exports = { RESERVE_MS, STALE_MS, baseType, capacityOf, sidMarks, takeDispatch, queueState, admitStep, denyMessage };
