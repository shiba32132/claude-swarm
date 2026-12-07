import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Snapshot, SwarmAgent, SwarmTask, View } from '../types'

// Reads the event log written by the swarm hook (~/.claude/swarm/events.jsonl)
// and draws agent status + task history in a pane beside the chat.

const PANE = 'swarm-board'
const TITLE = 'Swarm'
const POLL_MS = 2000
const MAX_READ = 3 * 1024 * 1024 // newest 3 MiB of the log is plenty for the board
const PAGE = 15
const STALE_MS = 6 * 3600e3

const snapshot = atom({ plugin: 'swarm-board', key: 'snapshot' } as const,
  { agents: [], tasks: [], at: 0, source: '' } as Snapshot, { shape: 'snapshot-1' })
const view = atom({ plugin: 'swarm-board', key: 'view' } as const,
  { tab: 'agents', filter: '', page: 0, open: null } as View, { shape: 'view-1' })

type Roster = { type: string; slots: string[]; capacity: number; icon: string }
const ROSTER: Roster[] = [
  { type: 'lead', slots: ['Lead'], capacity: 3, icon: '♛' },
  { type: 'coder', slots: ['Coder 1', 'Coder 2', 'Coder 3'], capacity: 1, icon: '⌨' },
  { type: 'researcher', slots: ['Researcher'], capacity: 1, icon: '⌕' },
  { type: 'reviewer', slots: ['Reviewer 1', 'Reviewer 2'], capacity: 2, icon: '✓' },
  { type: 'tester', slots: ['Tester'], capacity: 1, icon: '➚' },
  { type: 'ux', slots: ['UX'], capacity: 1, icon: '◎' },
]

const MODEL_NAMES: Record<string, string> = {
  'claude-opus-5-5': 'Claude Opus 5.5', 'claude-sonnet-5-5': 'Claude Sonnet 5.5',
  'claude-haiku-5-5': 'Claude Haiku 5.5', 'claude-fable-5-2': 'Claude Fable 5.2',
}
const modelName = (m: string | null) => (m ? MODEL_NAMES[m] ?? m : '—')
const money = (c: number | null | undefined) => (c == null ? '—' : '$' + (c >= 1 ? c.toFixed(2) : c.toFixed(4)))
const dur = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  return m < 60 ? `${m}m ${String(s % 60).padStart(2, '0')}s` : `${Math.floor(m / 60)}h ${m % 60}m`
}
const ago = (ts: number | null, now: number) => {
  if (!ts) return '—'
  const s = (now - ts) / 1000
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)}m ago`
  if (s < 86400) return `${Math.round(s / 3600)}h ago`
  return `${Math.round(s / 86400)}d ago`
}
const STATUS_COLOR: Record<string, string> = {
  idle: 'success', completed: 'success', busy: 'warning', running: 'warning',
  failed: 'error', lost: 'error', blocked: 'suggestion', interrupted: 'suggestion',
}
const AGENT_TOOLS = new Set(['Agent', 'Task'])
const capitalize = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s)
const firstLine = (s: string): string => (s || '').split('\n')[0] ?? ''

type Ev = Record<string, any>

function workerStatus(last?: string): string {
  const s = (last || '').slice(0, 300)
  if (/^\s*(Status|Verdict):\s*(failed|FAIL)\b/im.test(s)) return 'failed'
  if (/^\s*(Status|Verdict):\s*(blocked|BLOCKED)\b/im.test(s)) return 'blocked'
  return 'completed'
}

// Same replay as dashboard/lib.js buildState, kept in step with it.
function build(events: Ev[], now: number): { agents: SwarmAgent[]; tasks: SwarmTask[] } {
  const tasks: SwarmTask[] = []
  const byAid = new Map<string, SwarmTask>()
  const leadOpen = new Map<string, SwarmTask>()
  const queue = new Map<string, Ev[]>()
  const holder = new Map<string, string>()
  const lastSeen = new Map<string, number>()
  const lastModel = new Map<string, string>()
  const sidOf = new Map<SwarmTask, string>()
  const slotFor = (type: string, aid: string) => {
    const slots = ROSTER.find(r => r.type === type)?.slots ?? [type]
    for (const s of slots) {
      const t = byAid.get(holder.get(s) ?? '')
      if (!t || t.status !== 'running') { holder.set(s, aid); return s }
    }
    return slots[0] ?? type
  }
  for (const e of events) {
    if (e.ev === 'lead_start') {
      const prev = leadOpen.get(e.sid)
      if (prev && prev.status === 'running') { prev.status = 'interrupted'; prev.end = e.ts }
      const t: SwarmTask = { id: `${e.sid}:${e.ts}`, type: 'lead', agent: 'Lead', desc: e.prompt ?? '', status: 'running',
        start: e.ts, end: null, cost: null, model: null, requestedBy: e.user || 'you', cwd: e.cwd ?? '' }
      leadOpen.set(e.sid, t); sidOf.set(t, e.sid); tasks.push(t); lastSeen.set('Lead', e.ts)
    } else if (e.ev === 'lead_stop') {
      const t = leadOpen.get(e.sid)
      if (t && t.status === 'running') {
        Object.assign(t, { status: 'completed', end: e.ts, cost: e.cost ?? null, model: e.model ?? null, result: e.last, tokens: e.tokens })
        if (e.model) lastModel.set('lead', e.model)
      }
      lastSeen.set('Lead', e.ts)
    } else if (e.ev === 'dispatch') {
      const k = `${e.sid}|${e.type}`
      queue.set(k, [...(queue.get(k) ?? []), e])
    } else if (e.ev === 'agent_start') {
      const d = queue.get(`${e.sid}|${e.type}`)?.shift()
      const t: SwarmTask = { id: e.aid, type: e.type, agent: '', desc: d?.desc ?? e.type, brief: d?.brief, status: 'running',
        start: e.ts, end: null, cost: null, model: null, requestedBy: 'Lead', cwd: e.cwd ?? '' }
      if (d?.tuid) t.tuid = d.tuid
      t.agent = slotFor(e.type, e.aid)
      byAid.set(e.aid, t); sidOf.set(t, e.sid); tasks.push(t); lastSeen.set(t.agent, e.ts)
    } else if (e.ev === 'agent_stop') {
      const t = byAid.get(e.aid)
      if (t) {
        Object.assign(t, { status: workerStatus(e.last), end: e.ts, cost: e.cost ?? null, model: e.model ?? null, result: e.last, tokens: e.tokens })
        if (e.model) lastModel.set(t.type, e.model)
        lastSeen.set(t.agent, e.ts)
      }
    } else if (e.ev === 'session_end') {
      for (const t of tasks) if (t.status === 'running' && sidOf.get(t) === e.sid) { t.status = 'interrupted'; t.end = e.ts }
    }
  }
  for (const t of tasks) if (t.status === 'running' && now - t.start > STALE_MS) t.status = 'lost'
  const agent = (name: string, type: string, icon: string, capacity: number): SwarmAgent => {
    const mine = tasks.filter(t => t.agent === name)
    const running = mine.filter(t => t.status === 'running')
    return { name, type, icon, capacity, status: running.length ? 'busy' : 'idle', active: running.length,
      current: running.map(t => firstLine(t.desc)), model: lastModel.get(type) ?? null, tasks: mine.length,
      cost: mine.reduce((a, t) => a + (t.cost ?? 0), 0), lastUpdated: lastSeen.get(name) ?? null }
  }
  const agents = ROSTER.flatMap(r => r.slots.map(s => agent(s, r.type, r.icon, r.capacity)))
  for (const t of tasks) if (!agents.some(a => a.name === t.agent)) agents.push(agent(t.agent, t.type, '•', 1))
  tasks.sort((a, b) => b.start - a.start)
  return { agents, tasks }
}

let logPath = ''
let seenSize = -1
let seenMtime = 0


async function refresh($: EngineInterface) {
  try {
    const now = await $.clock.now()
    if (!logPath) {
      const home = (await $.env.get('SWARM_HOME')) ??
        `${(await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? ''}/.claude/swarm`
      logPath = `${home}/events.jsonl`
    }
    let text = ''
    try {
      const st = await $.fs.stat(logPath)
      const mtime = st.mtimeMs
      if (st.size === seenSize && mtime === seenMtime) {
        await update($, snapshot, s => ({ ...s, at: now })) // keep ages/elapsed ticking
        return
      }
      seenSize = st.size; seenMtime = mtime
      const offset = Math.max(0, st.size - MAX_READ)
      text = await $.fs.read(logPath, { offset, length: st.size - offset })
      if (offset > 0) text = text.slice(text.indexOf('\n') + 1)
    } catch {
      text = ''
    }
    const events: Ev[] = []
    for (const line of text.split('\n')) {
      if (!line) continue
      try {
        const e = JSON.parse(line)
        if (e.type) e.type = String(e.type).split(':').pop()
        events.push(e)
      } catch { /* torn line */ }
    }
    const { agents, tasks } = build(events, now)
    await update($, snapshot, () => ({ agents, tasks, at: now, source: logPath }))
  } catch (err) {
    await update($, snapshot, s => ({ ...s, error: String(err) }))
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'swarm-board', description: 'Open the swarm pane: agent status and task history' })
    void $.ui.open({ id: PANE, title: TITLE })
    await refresh($)
    $.clock.every(POLL_MS, () => { void refresh($) })
    return next(e)
  })

  on('command.run', { command: 'swarm-board' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })
    await refresh($)
    return { text: 'Swarm pane opened.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const snap = await read($, snapshot)
    const v = await read($, view)
    const now = snap.at || Date.now()
    const setView = (patch: Partial<View>) => update($, view, cur => ({ ...cur, ...patch }))
    const cols = e.props.bodyColumns ?? 100
    const wide = cols >= 90

    const day = new Date(now); day.setHours(0, 0, 0, 0)
    const today = snap.tasks.filter(t => t.start >= day.getTime())
    const busy = snap.agents.filter(a => a.status === 'busy').length
    const running = snap.tasks.filter(t => t.status === 'running').length

    const Cell = (p: { w: number | 'grow'; children: any; color?: string; dim?: boolean; bold?: boolean; right?: boolean }) => (
      <Box width={p.w === 'grow' ? undefined : p.w} flexGrow={p.w === 'grow' ? 1 : 0} flexShrink={p.w === 'grow' ? 1 : 0} paddingRight={1} justifyContent={p.right ? 'flex-end' : 'flex-start'}>
        <Text wrap="truncate-end" color={p.color} dimColor={p.dim} bold={p.bold} tabular>{p.children}</Text>
      </Box>
    )
    const Badge = ({ s }: { s: string }) => <Text color={STATUS_COLOR[s] ?? 'inactive'} bold>● {s.toUpperCase()}</Text>

    const tabs = (
      <Box flexDirection="row" gap={1} marginBottom={1}>
        <Button key="tab-agents" hotkey="a" variant={v.tab === 'agents' ? 'primary' : undefined}
          onPress={() => setView({ tab: 'agents', open: null })}>Agents</Button>
        <Button key="tab-tasks" hotkey="t" variant={v.tab === 'tasks' ? 'primary' : undefined}
          onPress={() => setView({ tab: 'tasks', open: null })}>Tasks ({snap.tasks.length})</Button>
        {v.filter ? <Button key="clear" onPress={() => setView({ filter: '', page: 0 })}>✕ {v.filter}</Button> : null}
        <Text dimColor>  {busy}/{snap.agents.length} busy · {running} running · today {today.length} tasks · {money(today.reduce((a, t) => a + (t.cost ?? 0), 0))}</Text>
      </Box>
    )

    if (snap.error || !snap.source) {
      return <Box flexDirection="column">{tabs}<Text dimColor>{snap.error ?? 'Loading…'}</Text></Box>
    }

    if (v.tab === 'agents') {
      return (
        <Box flexDirection="column">
          {tabs}
          <Box flexDirection="row">
            <Cell w={16} dim bold>NAME</Cell><Cell w={9} dim bold>STATUS</Cell><Cell w={9} dim bold>CAPACITY</Cell>
            <Cell w={18} dim bold>MODEL</Cell>{wide ? <Cell w={7} dim bold right>TASKS</Cell> : null}
            {wide ? <Cell w={10} dim bold right>COST</Cell> : null}<Cell w={11} dim bold>UPDATED</Cell>
            {wide ? <Cell w="grow" dim bold>CURRENT</Cell> : null}
          </Box>
          {snap.agents.map(a => (
            <Button key={`agent-${a.name}`} plain label={a.name} onPress={() => setView({ tab: 'tasks', filter: a.name, page: 0, open: null })}>
              <Box flexDirection="row">
                <Cell w={16} bold>{a.icon} {a.name}</Cell>
                <Cell w={9} color={STATUS_COLOR[a.status]}>● {a.status.toUpperCase()}</Cell>
                <Cell w={9}>{a.active} / {a.capacity}</Cell>
                <Cell w={18}>{modelName(a.model)}</Cell>
                {wide ? <Cell w={7} right>{String(a.tasks)}</Cell> : null}
                {wide ? <Cell w={10} right>{money(a.cost)}</Cell> : null}
                <Cell w={11} dim>{ago(a.lastUpdated, now)}</Cell>
                {wide ? <Cell w="grow" color="warning">{a.current[0] ?? ''}</Cell> : null}
              </Box>
            </Button>
          ))}
        </Box>
      )
    }

    const rows = v.filter ? snap.tasks.filter(t => t.agent === v.filter || t.status === v.filter) : snap.tasks
    const open = v.open ? snap.tasks.find(t => t.id === v.open) : undefined
    if (open) {
      return (
        <Box flexDirection="column">
          {tabs}
          <Button key="back" onPress={() => setView({ open: null })}>‹ Back</Button>
          <Text bold wrap="wrap">{open.desc}</Text>
          <Text><Badge s={open.status} />  {open.agent} ({open.type}) · requested by {open.requestedBy}</Text>
          <Text dimColor>{modelName(open.model)} · {money(open.cost)} · {dur((open.end ?? now) - open.start)} · {new Date(open.start).toLocaleString()}</Text>
          {open.tokens ? <Text dimColor>tokens: {open.tokens.input + open.tokens.cacheRead + open.tokens.cacheWrite} in · {open.tokens.output} out</Text> : null}
          <Text dimColor>{open.cwd}</Text>
          {open.brief ? <Box flexDirection="column" marginTop={1}><Text bold>Brief from Lead</Text><Text wrap="wrap" maxLines={14}>{open.brief}</Text></Box> : null}
          {open.result ? <Box flexDirection="column" marginTop={1}><Text bold>Result</Text><Text wrap="wrap" maxLines={14}>{open.result}</Text></Box> : null}
        </Box>
      )
    }
    const pages = Math.max(1, Math.ceil(rows.length / PAGE))
    const page = Math.min(v.page, pages - 1)
    const slice = rows.slice(page * PAGE, page * PAGE + PAGE)
    return (
      <Box flexDirection="column">
        {tabs}
        <Box flexDirection="row">
          <Cell w={wide ? 40 : 28} dim bold>DESCRIPTION</Cell><Cell w={13} dim bold>STATUS</Cell>
          <Cell w={9} dim bold right>COST</Cell>{wide ? <Cell w={17} dim bold>MODEL</Cell> : null}
          <Cell w={12} dim bold>AGENT</Cell>{wide ? <Cell w={12} dim bold>REQUESTED BY</Cell> : null}
          <Cell w={9} dim bold right>ELAPSED</Cell>
        </Box>
        {slice.length === 0 ? <Text dimColor>No tasks yet. Give Claude a task.</Text> : null}
        {slice.map(t => (
          <Button key={`task-${t.id}`} plain label={firstLine(t.desc).slice(0, 60) || t.id} onPress={() => setView({ open: t.id })}>
            <Box flexDirection="row">
              <Cell w={wide ? 40 : 28}>{firstLine(t.desc)}</Cell>
              <Cell w={13} color={STATUS_COLOR[t.status]}>● {t.status.toUpperCase()}</Cell>
              <Cell w={9} right>{money(t.cost)}</Cell>
              {wide ? <Cell w={17}>{modelName(t.model)}</Cell> : null}
              <Cell w={12}>{t.agent}</Cell>
              {wide ? <Cell w={12} dim>{t.requestedBy}</Cell> : null}
              <Cell w={9} right>{dur((t.end ?? now) - t.start)}</Cell>
            </Box>
          </Button>
        ))}
        <Box flexDirection="row" gap={1} marginTop={1}>
          <Text dimColor>{rows.length ? page * PAGE + 1 : 0}–{Math.min(rows.length, (page + 1) * PAGE)} of {rows.length}</Text>
          {page > 0 ? <Button key="prev" hotkey="[" onPress={() => setView({ page: page - 1 })}>‹ Prev</Button> : null}
          {page < pages - 1 ? <Button key="next" hotkey="]" onPress={() => setView({ page: page + 1 })}>Next ›</Button> : null}
        </Box>
      </Box>
    )
  })

  // Names the swarm agent on the Agent tool's gray transcript row.
  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (!AGENT_TOOLS.has(e.props.tool) || e.props.isExpanded) return next(e)
    const snap = await read($, snapshot)
    const task = snap.tasks.find(t => t.tuid === e.props.tool_use_id)
    const input = (e.props.input ?? {}) as { subagent_type?: unknown }
    const type = typeof input.subagent_type === 'string' ? input.subagent_type.split(':').pop() ?? '' : ''
    const name = task?.agent || capitalize(type)
    if (!name) return next(e)
    const row = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    const done = task ? task.status !== 'running' : !e.props.isRunning
    return (
      <Box flexDirection="row" gap={1}>
        <Text bold color={done ? undefined : 'warning'} dimColor={done}>{name}</Text>
        {row}
      </Box>
    )
  })

  // Neither Spinner nor ToolProgress carries the "N subagents working" text,
  // so running swarm agents get a dim band above the prompt instead.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const snap = await read($, snapshot)
    const running = snap.tasks.filter(t => t.status === 'running' && t.type !== 'lead').slice(0, 3)
    if (!running.length) return next(e)
    const now = snap.at || Date.now()
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        {running.map(t => (
          <Box key={t.id}><Text dimColor wrap="truncate-end">● {t.agent} · {firstLine(t.desc)} · {dur(now - t.start)}</Text></Box>
        ))}
      </Box>
    )
  })
}
