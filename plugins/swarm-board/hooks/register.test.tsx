import type { ThemeMessageRule, ThemeSetArgs } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import expected from './__fixtures__/parity.expected.js'
import parityLog from './__fixtures__/parity.jsonl.js'
import { checkColors } from './make-colors.js'
import { backdrop as backdropSvg, build, labSvg, markStuck, marketSvg } from './register'
import { SCENE_BACK, SCENE_MS, SCENE_NORMAL, SCENE_OUT } from './scene.js'

const NOW = 1_800_000_000_000
const LOG = [
  { ts: NOW - 60_000, ev: 'lead_start', sid: 's1', cwd: '/w/demo', type: 'lead', prompt: 'Add multiply to calc.js', user: 'you' },
  { ts: NOW - 55_000, ev: 'dispatch', sid: 's1', type: 'coder', desc: 'Add multiply', brief: 'Goal: add multiply' },
  { ts: NOW - 54_000, ev: 'agent_start', sid: 's1', cwd: '/w/demo', aid: 'a1', type: 'coder' },
  { ts: NOW - 30_000, ev: 'agent_stop', sid: 's1', aid: 'a1', type: 'coder', last: 'Status: completed', cost: 0.21, model: 'claude-opus-5-5' },
  { ts: NOW - 29_000, ev: 'dispatch', sid: 's1', tuid: 'tu1', type: 'coder-lite', desc: 'Second slice' },
  { ts: NOW - 28_000, ev: 'agent_start', sid: 's1', cwd: '/w/demo', aid: 'a2', type: 'coder-lite' },
  { ts: NOW - 27_000, ev: 'dispatch', sid: 's1', type: 'coder-lite', desc: 'Third slice' },
  { ts: NOW - 26_000, ev: 'agent_start', sid: 's1', cwd: '/w/demo', aid: 'a3', type: 'coder-lite' },
].map(e => JSON.stringify(e)).join('\n') + '\n'

const pane = (surface: 'terminal' | 'desktop') => ({
  plugin: 'swarm-board', component: 'Pane', requestId: 'swarm-board', surface,
  props: { title: 'Swarm', isFocused: false, bodyColumns: 120, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
}) as const

test('agents and tasks come from the event log, on terminal and desktop', async ($, on) => {
  on('command.register', () => ({ value: { command: 'swarm-board' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('clock.now', () => ({ value: NOW }))
  on('clock.every', () => ({ value: undefined }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/me' : undefined }))
  on('fs.stat', (_, e: any) => {
    if (e.path.endsWith('events.1.jsonl')) throw new Error('ENOENT')
    return { value: { size: LOG.length, mtimeMs: 1, kind: 'file', isLink: false } }
  })
  on('fs.read', () => ({ value: LOG }))

  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount(pane(surface))
    // Coder 1 finished; Coder 2 and 3 are busy with the later slices.
    expect((await ui.find({ type: 'Text', text: /Second slice/ }))?.text).toBe('Second slice')
    expect((await ui.find({ type: 'Text', text: /Third slice/ }))?.text).toBe('Third slice')
    expect((await ui.find({ type: 'Text', text: /Coder 3/ }))?.text).toContain('Coder 3')

    await ui.press({ key: 'tab-tasks' })
    expect((await ui.find({ type: 'Text', text: /Add multiply to calc/ }))?.text).toBe('Add multiply to calc.js')
    expect((await ui.find({ type: 'Text', text: /^\$0\.2100$/ }))?.text).toBe('$0.2100')
    await ui.press({ key: 'tab-agents' })
    await ui.unmount()
  }
})

// rotated: the text of events.1.jsonl (none when undefined), as the hook leaves it past 32 MB
// other: more files by path (an agent's transcript) as {text, mtimeMs}
const engine = (on: any, log = LOG, remote = { text: '', mtimeMs: 0 }, rotated?: string, other: Record<string, { text: string; mtimeMs: number }> = {}) => {
  // On Windows the engine hands the hooks a resolved path (drive letter, backslashes): match on the POSIX form.
  const posix = (p: string) => p.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '')
  const file = (p: string) => {
    const hit = Object.keys(other).find(k => posix(k) === posix(p))
    if (hit) return other[hit]!
    if (p.endsWith('events.1.jsonl')) { if (rotated === undefined) throw new Error('ENOENT'); return { text: rotated, mtimeMs: 1 } }
    return p.endsWith('remote-events.jsonl') ? remote : { text: log, mtimeMs: 1 }
  }
  on('command.register', () => ({ value: { command: 'swarm-board' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('clock.now', () => ({ value: NOW }))
  on('clock.every', () => ({ value: undefined }))
  on('env.get', (_: unknown, e: any) => ({ value: e.name === 'HOME' ? '/home/me' : undefined }))
  on('fs.stat', (_: unknown, e: any) => ({ value: { size: file(e.path).text.length, mtimeMs: file(e.path).mtimeMs, kind: 'file', isLink: false } }))
  on('fs.read', (_: unknown, e: any) => ({ value: file(e.path).text }))
  // Stands for the engine's own drawing of a row the mod passes on.
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine {e.component}</Text>
  })
}

const toolUse = (surface: 'terminal' | 'desktop', tool: string, id: string, input: unknown) => ({
  plugin: 'swarm-board', component: 'ToolUse', requestId: id, surface,
  props: { tool_use_id: id, tool, input, isRunning: true, isErrored: false, isInterrupted: false },
}) as const

test('the Agent row names the swarm agent; other rows are untouched', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    let ui = await $.ui.mount(toolUse(surface, 'Agent', 'tu1', { subagent_type: 'coder-lite', description: 'Second slice' }))
    expect((await ui.find({ type: 'Text', text: /Coder/ }))?.text).toBe('Coder 2')
    expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine ToolUse')
    await ui.unmount()

    ui = await $.ui.mount(toolUse(surface, 'Agent', 'tu9', { subagent_type: 'swarm:tester', description: 'x' }))
    expect((await ui.find({ type: 'Text', text: /Tester/ }))?.text).toBe('Tester')
    await ui.unmount()

    ui = await $.ui.mount(toolUse(surface, 'Bash', 'tu2', { command: 'ls' }))
    expect(await ui.find({ type: 'Text', text: /Coder|Tester/ })).toBeFalsy()
    expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine ToolUse')
    await ui.unmount()
  }
})

test('the band above the prompt lists running swarm agents', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({
      plugin: 'swarm-board', component: 'AbovePrompt', surface,
      props: { hasSurvey: false, isCollapsed: false, isWorking: true, maxRows: 10, bodyColumns: 100,
        scroll: { offset: 0, bodyRows: 10 }, view: {} },
    } as const)
    expect((await ui.find({ type: 'Text', text: /Second slice/ }))?.text).toBe('● Coder 2 · Second slice · 28s')
    expect((await ui.find({ type: 'Text', text: /Third slice/ }))?.text).toBe('● Coder 3 · Third slice · 26s')
    expect(await ui.find({ type: 'Text', text: /Add multiply/ })).toBeFalsy()
    await ui.unmount()
  }
})

test('markStuck(): a running agent silent for stuckMs is marked, as dashboard/lib.js; status unchanged', async () => {
  const { tasks } = build([
    { ts: NOW - 5e6, ev: 'agent_start', sid: 's', aid: 'old', type: 'tester', tp: '/t/old.jsonl' },
    { ts: NOW - 5e6, ev: 'agent_start', sid: 's', aid: 'fresh', type: 'tester', tp: '/t/fresh.jsonl' },
    { ts: NOW - 5e6, ev: 'agent_start', sid: 's', aid: 'nofile', type: 'tester', tp: '/t/none.jsonl' },
    { ts: NOW - 5e6, ev: 'agent_start', sid: 's', aid: 'notp', type: 'tester' },
    { ts: NOW - 5e6, ev: 'agent_start', sid: 's', aid: 'done', type: 'tester', tp: '/t/old.jsonl' },
    { ts: NOW - 1e6, ev: 'agent_stop', sid: 's', aid: 'done', type: 'tester', last: 'Status: completed' },
  ], NOW)
  const mt = new Map([['/t/old.jsonl', NOW - 3000e3], ['/t/fresh.jsonl', NOW - 60e3]])
  const marked = markStuck(tasks, NOW, mt, 2700e3)
  expect(marked.map(t => [t.id, t.status, t.stuck ?? false, t.silentMs ?? null])).toEqual([
    ['old', 'running', true, 3000e3], ['fresh', 'running', false, 60e3], ['nofile', 'running', false, null],
    ['notp', 'running', false, null], ['done', 'completed', false, null]])
  // marks are recomputed, never sticky: the agent wrote again
  expect(markStuck(marked, NOW, new Map([['/t/old.jsonl', NOW]]), 2700e3)[0]!.stuck).toBeUndefined()
})

test('build(): an agent stopped before it finished (killed) is interrupted, as dashboard/lib.js', async () => {
  const { tasks } = build([
    { ts: NOW - 5e4, ev: 'agent_start', sid: 's', aid: 'k', type: 'tester' },
    { ts: NOW - 1e4, ev: 'agent_stop', sid: 's', aid: 'k', type: 'tester', killed: true, last: 'Stopped before it finished' },
  ], NOW)
  expect(tasks.map(t => [t.id, t.status, t.end])).toEqual([['k', 'interrupted', NOW - 1e4]])
})

const STUCK_TP = '/home/me/.claude/projects/p/s1/subagents/agent-a9.jsonl'
const STUCK_LOG = JSON.stringify({ ts: NOW - 4000e3, ev: 'agent_start', sid: 's1', cwd: '/w/demo', aid: 'a9', type: 'tester', tp: STUCK_TP }) + '\n'
test('the pane and the band mark a stuck agent; it still shows running in its slot', async ($, on) => {
  engine(on, STUCK_LOG, undefined, undefined, { [STUCK_TP]: { text: '{}', mtimeMs: NOW - 3000e3 } })
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(pane('terminal'))
  expect((await ui.find({ type: 'Text', text: /STUCK/ }))?.text).toBe('⚠ STUCK')
  await ui.press({ key: 'tab-tasks' })
  expect((await ui.find({ type: 'Text', text: /STUCK/ }))?.text).toBe('⚠ STUCK 50m')
  await ui.unmount()
  const band = await $.ui.mount({
    plugin: 'swarm-board', component: 'AbovePrompt', surface: 'terminal',
    props: { hasSurvey: false, isCollapsed: false, isWorking: true, maxRows: 10, bodyColumns: 100,
      scroll: { offset: 0, bodyRows: 10 }, view: {} },
  } as const)
  expect((await band.find({ type: 'Text', text: /stuck/ }))?.text).toBe('⚠ Tester stuck? silent 50m 00s · tester · 1h 6m')
  await band.unmount()
})

// Every coder busy, so 'Fourth slice' waits; 'Wait then run' waited 10s and got Coder 1;
// two reviewers share Reviewer 1 (capacity 2); the tester's second call gave up.
// 'Orphan wait' outlived the 1800s max wait with no outcome (its hook died); the user denied
// 'Denied research', so the later researcher start pairs with 'Real research' instead.
const QLOG = [
  { ts: NOW - 1_900_000, ev: 'queued', sid: 's0', cwd: '/w/demo', tuid: 'to', type: 'coder', desc: 'Orphan wait', bg: false, busy: 3, cap: 3, pid: 4242 },
  { ts: NOW - 80_000, ev: 'dispatch', sid: 's1', tuid: 'tdenied', type: 'researcher', desc: 'Denied research' },
  { ts: NOW - 60_000, ev: 'lead_start', sid: 's1', cwd: '/w/demo', type: 'lead', prompt: 'Big job', user: 'you' },
  { ts: NOW - 59_000, ev: 'dispatch', sid: 's1', tuid: 'tc0', type: 'coder', desc: 'First slice' },
  { ts: NOW - 59_000, ev: 'agent_start', sid: 's1', cwd: '/w/demo', aid: 'c0', type: 'coder' },
  { ts: NOW - 50_000, ev: 'queued', sid: 's1', cwd: '/w/demo', tuid: 'tw', type: 'coder', desc: 'Wait then run', brief: 'b', bg: false, busy: 3, cap: 3 },
  { ts: NOW - 41_000, ev: 'agent_stop', sid: 's1', aid: 'c0', type: 'coder', last: 'Status: completed' },
  { ts: NOW - 40_000, ev: 'dispatch', sid: 's1', cwd: '/w/demo', tuid: 'tw', type: 'coder', desc: 'Wait then run', brief: 'b', bg: false },
  { ts: NOW - 40_000, ev: 'agent_start', sid: 's1', cwd: '/w/demo', aid: 'aw', type: 'coder' },
  { ts: NOW - 39_000, ev: 'dispatch', sid: 's1', tuid: 'tr1', type: 'reviewer', desc: 'Review A' },
  { ts: NOW - 39_000, ev: 'agent_start', sid: 's1', cwd: '/w/demo', aid: 'r1', type: 'reviewer' },
  { ts: NOW - 38_000, ev: 'dispatch', sid: 's1', tuid: 'tr2', type: 'reviewer', desc: 'Review B' },
  { ts: NOW - 38_000, ev: 'agent_start', sid: 's1', cwd: '/w/demo', aid: 'r2', type: 'reviewer' },
  { ts: NOW - 35_000, ev: 'dispatch', sid: 's1', tuid: 'tc2', type: 'coder', desc: 'Slice two' },
  { ts: NOW - 35_000, ev: 'agent_start', sid: 's1', cwd: '/w/demo', aid: 'c2', type: 'coder' },
  { ts: NOW - 34_000, ev: 'dispatch', sid: 's1', tuid: 'tc3', type: 'coder', desc: 'Slice three' },
  { ts: NOW - 34_000, ev: 'agent_start', sid: 's1', cwd: '/w/demo', aid: 'c3', type: 'coder' },
  { ts: NOW - 30_000, ev: 'dispatch', sid: 's1', tuid: 'tt', type: 'tester', desc: 'Test it' },
  { ts: NOW - 30_000, ev: 'agent_start', sid: 's1', cwd: '/w/demo', aid: 't1', type: 'tester' },
  { ts: NOW - 25_000, ev: 'queued', sid: 's1', cwd: '/w/demo', tuid: 'tz', type: 'tester', desc: 'Test again', bg: false, busy: 1, cap: 1 },
  { ts: NOW - 20_000, ev: 'queued', sid: 's1', cwd: '/w/demo', tuid: 'tq', type: 'coder', desc: 'Fourth slice', bg: false, busy: 3, cap: 3 },
  { ts: NOW - 10_000, ev: 'dispatch', sid: 's1', tuid: 'tres', type: 'researcher', desc: 'Real research' },
  { ts: NOW - 10_000, ev: 'agent_start', sid: 's1', cwd: '/w/demo', aid: 'rs', type: 'researcher' },
  { ts: NOW - 5_000, ev: 'queue_timeout', sid: 's1', tuid: 'tz', type: 'tester', waitedMs: 20_000 },
].map(e => JSON.stringify(e)).join('\n') + '\n'

test('queued tasks show in the pane, the band and the Agent row', async ($, on) => {
  engine(on, QLOG)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount(pane(surface))
    expect((await ui.find({ type: 'Text', text: /queued/ }))?.text).toContain('· 1 queued')
    expect((await ui.find({ type: 'Text', text: /waiting/ }))?.text).toBe(' +1 waiting')
    await ui.press({ key: 'tab-tasks' })
    expect((await ui.find({ type: 'Text', text: /QUEUED/ }))?.text).toBe('◌ QUEUED')
    expect((await ui.find({ type: 'Text', text: /Fourth slice/ }))?.text).toBe('Fourth slice')
    expect((await ui.find({ type: 'Text', text: /FAILED/ }))?.text).toBe('● FAILED')
    expect((await ui.find({ type: 'Text', text: /INTERRUPTED/ }))?.text).toBe('● INTERRUPTED')
    expect((await ui.find({ type: 'Text', text: /Real research/ }))?.text).toBe('Real research')
    expect(await ui.find({ type: 'Text', text: /Denied research/ })).toBeFalsy()
    await ui.press({ key: 'task-aw' })
    expect((await ui.find({ type: 'Text', text: /Waited/ }))?.text).toBe('Waited 10s for a free slot')
    await ui.press({ key: 'back' })
    await ui.press({ key: 'task-q:tq' })
    expect((await ui.find({ type: 'Text', text: /Waiting for a free/ }))?.text).toBe('Waiting for a free Coder agent… (20s)')
    await ui.press({ key: 'back' })
    await ui.press({ key: 'tab-agents' })
    await ui.unmount()

    const band = await $.ui.mount({
      plugin: 'swarm-board', component: 'AbovePrompt', surface,
      props: { hasSurvey: false, isCollapsed: false, isWorking: true, maxRows: 10, bodyColumns: 100,
        scroll: { offset: 0, bodyRows: 10 }, view: {} },
    } as const)
    expect((await band.find({ type: 'Text', text: /Fourth slice/ }))?.text).toBe('◌ Waiting for a Coder · Fourth slice · 20s')
    expect(await band.find({ type: 'Text', text: /Test again|Orphan wait/ })).toBeFalsy()
    await band.unmount()

    let row = await $.ui.mount(toolUse(surface, 'Agent', 'tq', { subagent_type: 'coder', description: 'Fourth slice' }))
    expect((await row.find({ type: 'Text', text: /Queued/ }))?.text).toBe('◌ Queued · waiting for a Coder')
    await row.unmount()

    row = await $.ui.mount(toolUse(surface, 'Agent', 'tw', { subagent_type: 'coder', description: 'Wait then run' }))
    expect((await row.find({ type: 'Text', text: /Coder/ }))?.text).toBe('Coder 1')
    expect(await row.find({ type: 'Text', text: /Queued/ })).toBeFalsy()
    await row.unmount()

    for (const id of ['tr1', 'tr2']) {
      row = await $.ui.mount(toolUse(surface, 'Agent', id, { subagent_type: 'reviewer', description: 'r' }))
      expect((await row.find({ type: 'Text', text: /Reviewer/ }))?.text).toBe('Reviewer 1')
      await row.unmount()
    }
  }
})

// Parity with dashboard/lib.js buildState: same fixture, same tasks in the same order.
// (JS copies of the dashboard's fixtures; dashboard/test/fixture-copy.test.js keeps them in step.)
test('build() replays the shared fixture like dashboard/lib.js', async () => {
  const events = parityLog.split('\n').filter(Boolean).map((l: string) => JSON.parse(l))
  const { tasks } = build(events, expected.now)
  expect(tasks.map(t => ({ id: t.id, status: t.status, agent: t.agent, waitedMs: t.waitedMs ?? null }))).toEqual(expected.tasks)
  // every interrupted task is closed
  expect(tasks.filter(t => t.status === 'interrupted' && t.end == null)).toEqual([])
})

// Another machine's events (copied by dashboard/sync.js) join the board while their copy is fresh.
const REMOTE = [
  { ts: NOW - 20_000, ev: 'lead_start', sid: 'r1', cwd: '/w/far', type: 'lead', prompt: 'Far lead', user: 'dev', host: 'vm-b', cpid: 77 },
  { ts: NOW - 15_000, ev: 'agent_start', sid: 'r1', cwd: '/w/far', aid: 'f1', type: 'coder', host: 'vm-b', cpid: 77 },
  { ts: NOW - 15_000, ev: 'agent_start', sid: 'r1', cwd: '/w/far', aid: 'f1', type: 'coder', host: 'vm-b', cpid: 77 }, // two syncs appended it
  { ts: NOW - 12_000, ev: 'queued', sid: 'r2', cwd: '/w/far', tuid: 'fq', type: 'tester', desc: 'Gone waiter', host: 'vm-b', pid: 88 },
  { ts: NOW - 11_000, ev: 'proc_gone', host: 'vm-b', pids: [88] },
].map(e => JSON.stringify(e)).join('\n') + '\n'

const twoFiles = (on: any, mtimeMs: number) => engine(on, LOG, { text: REMOTE, mtimeMs })

test('other machines: a fresh copy is merged and deduped, their dead pids end their tasks', async ($, on) => {
  twoFiles(on, NOW - 5_000)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(pane('desktop'))
  expect((await ui.find({ type: 'Text', text: /\d busy/ }))?.text).toContain('4/9 busy · 5 running') // Lead (2 leads), Coder 1 (far), Coder 2, Coder 3
  expect((await ui.find({ type: 'Text', text: /today/ }))?.text).toContain('today 7 tasks') // 4 local + far lead, far coder, gone waiter
  await ui.press({ key: 'tab-tasks' })
  await ui.press({ key: 'task-f1' })
  // running on Coder 1: pid 77 is vm-b's, never checked here
  expect((await ui.find({ type: 'Text', text: /RUNNING/ }))?.text).toContain('● RUNNING  Coder 1 (coder)')
  await ui.press({ key: 'back' })
  await ui.press({ key: 'task-q:fq' })
  expect((await ui.find({ type: 'Text', text: /INTERRUPTED/ }))?.text).toContain('● INTERRUPTED  — (tester)') // vm-b reported pid 88 gone
  await ui.unmount()
})

test('other machines: a stale copy (sync stopped) is ignored', async ($, on) => {
  twoFiles(on, NOW - 10 * 60_000)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(pane('desktop'))
  expect((await ui.find({ type: 'Text', text: /today/ }))?.text).toContain('today 4 tasks')
  await ui.unmount()
})

test('a rotated log (events.1.jsonl): a short current log continues in it, the replay sees both parts', async ($, on) => {
  const lines = LOG.split('\n').filter(Boolean)
  engine(on, lines.slice(4).join('\n') + '\n', undefined, lines.slice(0, 4).join('\n') + '\n')
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(pane('desktop'))
  expect((await ui.find({ type: 'Text', text: /today/ }))?.text).toContain('today 4 tasks')
  expect((await ui.find({ type: 'Text', text: /Second slice/ }))?.text).toBe('Second slice') // current part, paired with its dispatch
  await ui.unmount()
})

test('build(): a dispatch the permission check denied is never paired with a later agent_start', async () => {
  const { tasks } = build([
    { ts: 1, ev: 'dispatch', sid: 's1', tuid: 'td', type: 'coder', desc: 'denied call' },
    { ts: 2, ev: 'denied', sid: 's1', tuid: 'td', type: 'coder' },
    { ts: 3, ev: 'dispatch', sid: 's1', tuid: 'tr', type: 'coder', desc: 'real call' },
    { ts: 4, ev: 'agent_start', sid: 's1', aid: 'a1', type: 'coder' },
  ], 10)
  expect(tasks.map(t => t.desc)).toEqual(['real call'])
})

// The Lead row's model is this pane's session's, never another session's (or machine's) newest.
const LEADS = [
  { ts: NOW - 50_000, ev: 'lead_start', sid: 'mine', cwd: '/w/demo', type: 'lead', prompt: 'mine', user: 'you' },
  { ts: NOW - 40_000, ev: 'lead_stop', sid: 'mine', model: 'claude-opus-5-5' },
  { ts: NOW - 30_000, ev: 'lead_start', sid: 'other', cwd: '/w/x', type: 'lead', prompt: 'other', user: 'you', host: 'vm-b' },
  { ts: NOW - 20_000, ev: 'lead_stop', sid: 'other', model: 'claude-sonnet-5-5', host: 'vm-b' },
]

test('build(): the Lead row shows the given session\'s model only', async () => {
  const lead = (sid?: string) => build(LEADS, NOW, undefined, sid).agents.find(a => a.name === 'Lead')?.model
  expect(lead('mine')).toBe('claude-opus-5-5')
  expect(lead()).toBe(null)
})

test('the pane\'s Lead row shows the model of its own session', async ($, on) => {
  engine(on, LEADS.map(e => JSON.stringify(e)).join('\n') + '\n')
  on('session.id', () => ({ value: 'mine' }))
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(pane('desktop'))
  expect((await ui.find({ type: 'Text', text: /^Claude / }))?.text).toBe('Claude Opus 5.5')
  await ui.unmount()
})

const backdrop = (scene: string, surface: 'terminal' | 'desktop' | 'mobile' = 'desktop') => ({
  plugin: 'swarm-board', component: 'Backdrop', requestId: 'backdrop', surface,
  props: { scene, plugin: 'swarm-board', glass: false },
}) as const
const band = (surface: 'terminal' | 'desktop' | 'mobile', hasSurvey = false) => ({
  plugin: 'swarm-board', component: 'AbovePrompt', surface,
  props: { hasSurvey, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 10 }, view: {} },
}) as const
const SLOTS = ['Lead', 'Coder 1', 'Coder 2', 'Coder 3', 'Researcher', 'Reviewer 1', 'Reviewer 2', 'Tester', 'UX']

test('the backdrop is one Svg: the market scene, with a stall per slot only when there is a swarm log', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  for (const surface of ['desktop', 'mobile'] as const) {
    const ui = await $.ui.mount(backdrop('cho-saigon', surface))
    const svgs = await ui.findAll({ type: 'Svg' })
    expect(svgs.length).toBe(1)
    const source = String(svgs[0]?.props.source)
    for (const name of SLOTS) expect(source).toContain(`>${name}</text>`)
    expect(source.endsWith('</svg></svg>')).toBe(true)
    expect(String(svgs[0]?.props.alt)).toContain('a stall for each of the swarm\'s agents')
    expect(await ui.find({ type: 'Text', text: /engine/ })).toBeFalsy()
    await ui.unmount()
  }
})

// The engine's answers for a session, minus the clock (mock.clock answers it) and with no log when `log` is false.
const quiet = (on: any, log: boolean, cloud = false) => {
  on('command.register', () => ({ value: { command: 'swarm-board' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('env.get', (_: unknown, e: any) => ({ value: e.name === 'HOME' ? '/home/me' : cloud && e.name === 'CLAUDE_CODE_REMOTE' ? 'true' : undefined }))
  on('fs.stat', (_: unknown, e: any) => {
    if (!log || e.path.endsWith('remote-events.jsonl') || e.path.endsWith('events.1.jsonl')) throw new Error('ENOENT')
    return { value: { size: LOG.length, mtimeMs: 1, kind: 'file', isLink: false } }
  })
  on('fs.read', () => ({ value: LOG }))
}

test('no swarm log: the scene alone, no market', async ($, on) => {
  quiet(on, false)
  on('clock.now', () => ({ value: NOW }))
  on('clock.every', () => ({ value: undefined }))
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(backdrop('cho-saigon'))
  const svgs = await ui.findAll({ type: 'Svg' })
  expect(svgs.length).toBe(1)
  expect(String(svgs[0]?.props.source)).not.toContain('>Coder 1</text>')
  await ui.unmount()
})

test('another theme\'s backdrop, and the terminal, are passed on', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  for (const [scene, surface] of [['lagoon', 'desktop'], ['cho-saigon', 'terminal']] as const) {
    const ui = await $.ui.mount(backdrop(scene, surface))
    expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine Backdrop')
    expect(await ui.find({ type: 'Svg' })).toBeFalsy()
    await ui.unmount()
  }
})

// desktop rewrites a still scene at up to about twice its length, and holds a heavy one still: keep it light.
// milwaukee-lab's 70,000 (both floor plans) is an experiment, to be checked on the desktop app (docs/THEME-GUIDE.md, Size budget).
const BUDGETS = [['cho-saigon', 46_000], ['milwaukee-lab', 70_000], ['milwaukee-lab-sidebar', 70_000]] as const
test('each theme\'s backdrop stays under its budget, every mode and every slot busy or idle', () => {
  for (const [id, budget] of BUDGETS) for (const shown of ['normal', 'out', 'back'] as const) {
    for (const busy of [[], SLOTS, SLOTS.slice(0, 4), null]) expect(backdropSvg(shown, busy, id).source.length).toBeLessThan(budget)
  }
})

test('two dân phòng in olive green clear the middle in out and leave in back; the normal market has none', () => {
  const militia = /style="--t:#7a8a3e;--a:#5f7034"/g
  expect(SCENE_OUT.match(militia)).toHaveLength(2)
  expect(SCENE_BACK.match(militia)).toHaveLength(2)
  expect(SCENE_NORMAL).not.toMatch(militia)
})

test('marketSvg(): a seller per idle slot, small and pure vector, drawn from the scene\'s own sprites', () => {
  const all = marketSvg([])
  const none = marketSvg(SLOTS)
  expect(all.length).toBeLessThan(20_000)
  expect(all.match(/href="#mi"/g)).toHaveLength(SLOTS.length) // a seller at every idle stall
  expect(none.match(/href="#mb"/g)).toHaveLength(SLOTS.length) // goods under a cloth at every busy one
  expect(none).not.toContain('href="#mi"')
  for (const svg of [all, none]) {
    // only links to the scene's own drawings
    expect(svg.match(/href="[^"]*"/g)?.every(h => /^href="#\w+"$/.test(h))).toBe(true)
    expect(/url\(|data:|<image|&#|<style|<\?|\\\\|xlink/.test(svg)).toBe(false)
  }
  // every drawing it uses is in every mode of the scene
  for (const shown of ['normal', 'out', 'back'] as const) {
    const scene = backdropSvg(shown, null).source
    for (const [, id] of (all + none).matchAll(/href="#(\w+)"/g)) expect(scene).toContain(`id="${id}"`)
  }
})

test('session.start sets the cho-saigon look: colors, the scene and the calico cat bubble', async ($, on) => {
  const sets: ThemeSetArgs[] = []
  quiet(on, true)
  mock.clock(on)
  on('theme.set', (_, e) => (sets.push(e), { value: { isDrawn: true, requestId: 'r' } }) as never)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const look = sets.at(-1)
  expect(look?.backdrop).toEqual({ scene: 'cho-saigon', glass: { blur: 0, opacity: 0 } })
  const rule = look?.style?.UserMessage as ThemeMessageRule
  expect(rule.fill?.vector?.slice).toEqual([36, 44, 34, 30])
  expect(rule.backgroundColor).toBe('bg-user-message')
  expect(checkColors(look?.colors).filter(line => line.startsWith("Desktop won't paint"))).toEqual([])
  // Claude's replies on lantern-brown plates, each with a market good on its corner
  plates(look?.style?.AssistantMessage, 'assistant')
  expect(look?.style?.ToolUse).toMatchObject({ backgroundColor: 'bg-assistant-message', color: 'text-assistant-message' })
})

// What the market shows, read off the scene's alt text.
async function shown(ui: { findAll: (q: { type: string }) => Promise<{ props: Record<string, unknown> }[]> }) {
  const alt = String((await ui.findAll({ type: 'Svg' }))[0]?.props.alt)
  return alt.includes('steps aside') ? 'out' : alt.includes('walks back') ? 'back' : 'normal'
}

const beside = (surface: 'terminal' | 'desktop') => ({
  plugin: 'swarm-board', component: 'BesidePrompt', requestId: 'beside', surface,
  props: { maxColumns: 20, floatRows: 10, floatColumns: 100, isWorking: false, view: {} },
}) as const

test('the round shoo icon right of the message box clears the middle for 20 s, then the crowd comes back', async ($, on) => {
  quiet(on, true)
  const clock = mock.clock(on)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(beside('desktop'))
  const scene = await $.ui.mount(backdrop('cho-saigon', 'desktop'))
  expect(await shown(scene)).toBe('normal')
  // One small icon floating from a cell that takes no room, one column into the gutter right of the message box, at the bottom.
  const boxes = (await ui.findAll({ type: 'Box' })).map(b => b.props)
  const float = boxes.find(b => b.position === 'absolute')
  expect(boxes.some(b => b.width === 0)).toBe(true)
  expect(float).toMatchObject({ position: 'absolute', left: 1, bottom: 0 })
  expect(await ui.findAll({ type: 'Client' })).toHaveLength(1)
  expect(await ui.find({ type: 'Text', text: 'shoo' })).toBeUndefined()

  // A hover or a right click does nothing; a left click shoos.
  await ui.pointer({ type: 'move', x: 1, y: 1 })
  await ui.pointer({ type: 'up', x: 1, y: 1, button: 'right' })
  expect(await shown(scene)).toBe('normal')
  await ui.pointer({ type: 'down', x: 1, y: 1, button: 'left' })
  await ui.pointer({ type: 'up', x: 1, y: 1, button: 'left' })
  expect(await shown(scene)).toBe('out')
  // Text in the meantime does not cut the 20 s short.
  await clock.advance(5_000)
  await $.prompt.submit({ text: 'hi' } as never)
  await clock.advance(14_900)
  expect(await shown(scene)).toBe('out')
  await clock.advance(200)
  expect(await shown(scene)).toBe('back')
  await clock.advance(SCENE_MS + 300)
  expect(await shown(scene)).toBe('normal')
  await ui.unmount()
  await scene.unmount()
})

test('a cloud session draws no shoo icon (its page runs no Client); /swarm-board shoo clears the middle instead', async ($, on) => {
  quiet(on, true, true)
  const clock = mock.clock(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(beside('desktop'))
  expect(await ui.findAll({ type: 'Client' })).toHaveLength(0)
  const scene = await $.ui.mount(backdrop('cho-saigon', 'desktop'))
  expect(await shown(scene)).toBe('normal')
  const { text } = await $.command.run({ command: 'swarm-board', args: 'shoo' } as never)
  expect(text).toMatch(/20 s/)
  expect(await shown(scene)).toBe('out')
  await clock.advance(20_100)
  expect(await shown(scene)).toBe('back')
  await ui.unmount()
  await scene.unmount()
})

test('no shoo in the terminal or the band; the band stays away with no agents running', async ($, on) => {
  engine(on, '')
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const cell = await $.ui.mount(beside('terminal'))
  expect(await cell.findAll({ type: 'Client' })).toHaveLength(0)
  await cell.unmount()
  for (const [surface, survey] of [['terminal', false], ['desktop', false], ['mobile', false], ['desktop', true]] as const) {
    const ui = await $.ui.mount(band(surface, survey))
    expect(await ui.find({ key: 'shoo' })).toBeUndefined()
    expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine AbovePrompt')
    await ui.unmount()
  }
})

// Counts the theme calls, so a test can tell a set from a clear.
const themeCalls = (on: any) => {
  const calls: string[] = []
  on('theme.set', (_: unknown, e: ThemeSetArgs) => (calls.push(`set ${e.backdrop && 'scene' in e.backdrop ? e.backdrop.scene : ''}`), { value: { isDrawn: true, requestId: 'r' } }))
  on('theme.clear', () => (calls.push('clear'), { value: { isDrawn: false, reason: 'cleared' } }))
  return calls
}
const run = async ($: any, args: string) => String((await $.command.run({ command: 'swarm-board', args } as never)).text)

test('a new session starts on cho-saigon; /swarm-board theme lists the themes and the current one', async ($, on) => {
  quiet(on, true)
  mock.clock(on)
  const calls = themeCalls(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  expect(calls).toEqual(['set cho-saigon'])
  const text = await run($, 'theme')
  expect(text).toContain('cho-saigon (Chợ Sài Gòn) ← current')
  expect(text).toContain('none (Không theme)')
  expect(text).not.toContain('none (Không theme) ←')
})

test('/swarm-board theme <id> switches both ways (any case, saigon for short); an unknown id lists the ids', async ($, on) => {
  quiet(on, true)
  mock.clock(on)
  const calls = themeCalls(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  expect(await run($, 'theme NONE')).toMatch(/^Theme: none/)
  expect(calls.at(-1)).toBe('clear')
  expect(await run($, 'theme')).toContain('none (Không theme) ← current')
  expect(await run($, 'Theme Saigon')).toMatch(/^Theme: cho-saigon/)
  expect(calls.at(-1)).toBe('set cho-saigon')
  const before = calls.length
  const text = await run($, 'theme lagoon')
  expect(text).toBe('Unknown theme "lagoon". Themes: cho-saigon, milwaukee-lab, milwaukee-lab-sidebar, none.')
  expect(calls.length).toBe(before)
  expect(await run($, 'theme')).toContain('cho-saigon (Chợ Sài Gòn) ← current')
})

test('theme none: no market drawn, no shoo icon (the ▾ stays), and shoo has nothing to clear', async ($, on) => {
  quiet(on, true)
  mock.clock(on)
  themeCalls(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  await run($, 'theme none')
  const scene = await $.ui.mount(backdrop('cho-saigon', 'desktop'))
  expect(await scene.find({ type: 'Svg' })).toBeFalsy()
  await scene.unmount()

  const ui = await $.ui.mount(beside('desktop'))
  expect((await ui.find({ type: 'Client' }))?.props.props).toMatchObject({ theme: 'none' })
  expect(await ui.find({ type: 'Text', text: '↔', in: 'shoo' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: '▾', in: 'shoo' })).toBeTruthy()
  expect(await run($, 'shoo')).toMatch(/nothing to clear/)
  // A click where the icon stood does nothing.
  await ui.pointer({ type: 'up', x: 1, y: 2, button: 'left' })
  expect(await run($, 'theme')).toContain('none (Không theme) ← current')
  await ui.unmount()
})

test('the ▾ picker above the shoo icon opens the list; a pick switches the theme and comes back as the picker\'s props', async ($, on) => {
  quiet(on, true)
  mock.clock(on)
  const calls = themeCalls(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(beside('desktop'))
  expect((await ui.find({ type: 'Client' }))?.props.props).toMatchObject({ theme: 'cho-saigon' })
  expect(await ui.find({ type: 'Text', text: '↔', in: 'shoo' })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Không theme/, in: 'shoo' })).toBeUndefined()

  // Row 0 is the ▾ (the icon below it); open, the list takes rows 0-3 and the ▾ row 4.
  await ui.pointer({ type: 'up', x: 1, y: 0, button: 'left' })
  expect((await ui.find({ type: 'Text', text: /Chợ Sài Gòn/, in: 'shoo' }))?.text).toBe('● Chợ Sài Gòn')
  expect((await ui.find({ type: 'Text', text: /Milwaukee Lab$/, in: 'shoo' }))?.text).toBe('○ Milwaukee Lab')
  expect((await ui.find({ type: 'Text', text: /sidebar/, in: 'shoo' }))?.text).toBe('○ Milwaukee Lab · sidebar')
  expect((await ui.find({ type: 'Text', text: /Không theme/, in: 'shoo' }))?.text).toBe('○ Không theme')
  await ui.pointer({ type: 'up', x: 1, y: 3, button: 'left' })
  expect(calls.at(-1)).toBe('clear')
  expect(await run($, 'theme')).toContain('none (Không theme) ← current')
  expect((await ui.find({ type: 'Client' }))?.props.props).toMatchObject({ theme: 'none' })
  expect(await ui.find({ type: 'Text', text: /Không theme/, in: 'shoo' })).toBeUndefined() // closed after the pick
  expect(await ui.find({ type: 'Text', text: '↔', in: 'shoo' })).toBeUndefined()

  // And back.
  await ui.pointer({ type: 'up', x: 1, y: 0, button: 'left' })
  await ui.pointer({ type: 'up', x: 1, y: 0, button: 'left' })
  expect(calls.at(-1)).toBe('set cho-saigon')
  expect(await ui.find({ type: 'Text', text: '↔', in: 'shoo' })).toBeTruthy()
  await ui.unmount()
})

test('a reload on theme none clears nothing and sets nothing; on cho-saigon it wears the look again', async ($, on) => {
  quiet(on, true)
  mock.clock(on)
  const calls = themeCalls(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  await run($, 'theme none')
  const before = calls.length
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  expect(calls.length).toBe(before)
  expect(await run($, 'theme')).toContain('none (Không theme) ← current')
  await run($, 'theme cho-saigon')
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  expect(calls.slice(before)).toEqual(['set cho-saigon', 'set cho-saigon'])
})

test('rapid switches none → saigon → none each clear or set once, in order', async ($, on) => {
  quiet(on, true)
  mock.clock(on)
  const calls = themeCalls(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  for (const id of ['none', 'saigon', 'none', 'cho-saigon', 'none']) await run($, `theme ${id}`)
  expect(calls).toEqual(['set cho-saigon', 'clear', 'set cho-saigon', 'clear', 'set cho-saigon', 'clear'])
  expect(await run($, 'theme')).toContain('none (Không theme) ← current')
})

test('theme ids take any case and stray whitespace; a near miss is unknown and changes nothing', async ($, on) => {
  quiet(on, true)
  mock.clock(on)
  const calls = themeCalls(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  expect(await run($, 'theme SAIGON')).toMatch(/^Theme: cho-saigon/)
  expect(await run($, '  theme \t none  ')).toMatch(/^Theme: none/)
  expect(await run($, 'THEME Cho-Saigon')).toMatch(/^Theme: cho-saigon/)
  expect(await run($, 'theme   ')).toContain('cho-saigon (Chợ Sài Gòn) ← current')
  const before = calls.length
  for (const id of ['cho saigon', 'chosaigon', 'Chợ-Sài-Gòn', 'non']) expect(await run($, `theme ${id}`)).toMatch(/^Unknown theme/)
  expect(calls.length).toBe(before)
  expect(await run($, 'theme')).toContain('cho-saigon (Chợ Sài Gòn) ← current')
})

test('a picker post with an unknown theme or malformed data changes nothing', async ($, on) => {
  quiet(on, true)
  mock.clock(on)
  const calls = themeCalls(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(beside('desktop'))
  for (const data of [{ theme: 'lagoon' }, { theme: 5 }, { theme: null }, { themes: 'none' }, {}, [], 'none', 'theme', 42, null, true])
    await ui.post(data as never)
  expect(calls).toEqual(['set cho-saigon'])
  expect((await ui.find({ type: 'Client' }))?.props.props).toMatchObject({ theme: 'cho-saigon' })
  expect(await run($, 'theme')).toContain('cho-saigon (Chợ Sài Gòn) ← current')
  // A well-formed post with an alias or another case still picks.
  await ui.post({ theme: 'NONE' })
  expect(calls.at(-1)).toBe('clear')
  expect((await ui.find({ type: 'Client' }))?.props.props).toMatchObject({ theme: 'none' })
  await ui.unmount()
})

test('a cloud session switches themes by command, and draws the market again on cho-saigon', async ($, on) => {
  quiet(on, true, true)
  mock.clock(on)
  const calls = themeCalls(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  expect(await run($, 'theme none')).toMatch(/^Theme: none/)
  expect(await run($, 'shoo')).toMatch(/nothing to clear/)
  let scene = await $.ui.mount(backdrop('cho-saigon', 'desktop'))
  expect(await scene.find({ type: 'Svg' })).toBeFalsy()
  await scene.unmount()
  expect(await run($, 'theme saigon')).toMatch(/^Theme: cho-saigon/)
  expect(calls).toEqual(['set cho-saigon', 'clear', 'set cho-saigon'])
  scene = await $.ui.mount(backdrop('cho-saigon', 'mobile'))
  expect(await shown(scene)).toBe('normal')
  await scene.unmount()
  const ui = await $.ui.mount(beside('desktop'))
  expect(await ui.findAll({ type: 'Client' })).toHaveLength(0)
  await ui.unmount()
})

test('back on cho-saigon wears the whole look again (colors, scene, cat bubble) and the backdrop draws the market', async ($, on) => {
  const sets: ThemeSetArgs[] = []
  quiet(on, true)
  mock.clock(on)
  on('theme.set', (_, e) => (sets.push(e), { value: { isDrawn: true, requestId: 'r' } }) as never)
  on('theme.clear', () => ({ value: { isDrawn: false, reason: 'cleared' } }) as never)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const first = sets[0]
  await run($, 'theme none')
  await run($, 'theme saigon')
  expect(sets).toHaveLength(2)
  // the same look, but for the reply stickers: those are picked anew
  const goods = (l?: ThemeSetArgs) => ({ ...l, style: { ...l?.style, AssistantMessage: undefined } })
  expect(goods(sets[1])).toEqual(goods(first))
  plates(sets[1]?.style?.AssistantMessage, 'assistant')
  expect((sets[1]?.style?.UserMessage as ThemeMessageRule).fill?.vector?.slice).toEqual([36, 44, 34, 30])
  expect(await run($, '')).toContain('message styles: on')
  const scene = await $.ui.mount(backdrop('cho-saigon', 'desktop'))
  const svgs = await scene.findAll({ type: 'Svg' })
  expect(svgs).toHaveLength(1)
  for (const name of SLOTS) expect(String(svgs[0]?.props.source)).toContain(`>${name}</text>`)
  await scene.unmount()
})

test('shoo on theme none (post or command) moves no crowd; a shoo\'s timers left running draw nothing on none', async ($, on) => {
  quiet(on, true)
  const clock = mock.clock(on)
  themeCalls(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(beside('desktop'))
  // Shoo on cho-saigon, then go to none while its 20 s run.
  await ui.pointer({ type: 'up', x: 1, y: 1, button: 'left' })
  await ui.post({ theme: 'none' })
  for (const step of [5_000, 15_100, SCENE_MS + 300]) {
    await clock.advance(step)
    const scene = await $.ui.mount(backdrop('cho-saigon', 'desktop'))
    expect(await scene.find({ type: 'Svg' })).toBeFalsy()
    await scene.unmount()
  }
  await ui.post('shoo')
  expect(await run($, 'shoo')).toMatch(/nothing to clear/)
  // Back on cho-saigon the market is at its normal day: neither shoo on none cleared it.
  await ui.post({ theme: 'cho-saigon' })
  const scene = await $.ui.mount(backdrop('cho-saigon', 'desktop'))
  expect(await shown(scene)).toBe('normal')
  await scene.unmount()
  await ui.unmount()
})

test('the picker\'s rows: closed, row 0 is the ▾ and rows 1-3 the icon; open, a row per theme, then the ▾, then the icon', async ($, on) => {
  quiet(on, true)
  mock.clock(on)
  const calls = themeCalls(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(beside('desktop'))
  const scene = await $.ui.mount(backdrop('cho-saigon', 'desktop'))
  const isOpen = async () => !!(await ui.find({ type: 'Text', text: /Không theme/, in: 'shoo' }))
  // Closed: each icon row shoos; none opens the list.
  for (const y of [1, 2, 3]) {
    await ui.pointer({ type: 'up', x: 0, y, button: 'left' })
    expect(await isOpen()).toBe(false)
  }
  expect(await shown(scene)).toBe('out')
  expect(calls).toEqual(['set cho-saigon'])
  // A down alone or a right click does not open it.
  await ui.pointer({ type: 'down', x: 1, y: 0, button: 'left' })
  await ui.pointer({ type: 'up', x: 1, y: 0, button: 'right' })
  expect(await isOpen()).toBe(false)
  await ui.pointer({ type: 'up', x: 1, y: 0, button: 'left' })
  expect(await isOpen()).toBe(true)
  expect((await ui.find({ type: 'Text', text: '▴', in: 'shoo' }))).toBeTruthy()
  // Open: row 4 is the ▾ (closes, picks nothing); rows 5-7 the icon (shoo, list stays open).
  await ui.pointer({ type: 'up', x: 1, y: 5, button: 'left' })
  expect(await isOpen()).toBe(true)
  expect(calls).toEqual(['set cho-saigon'])
  await ui.pointer({ type: 'up', x: 1, y: 4, button: 'left' })
  expect(await isOpen()).toBe(false)
  expect(calls).toEqual(['set cho-saigon'])
  // Picking the current theme again closes the list and wears it again.
  await ui.pointer({ type: 'up', x: 1, y: 0, button: 'left' })
  await ui.pointer({ type: 'up', x: 1, y: 0, button: 'left' })
  expect(await isOpen()).toBe(false)
  expect(calls).toEqual(['set cho-saigon', 'set cho-saigon'])
  // On none, open: rows 0-3 themes, row 4 the ▾; below it nothing happens.
  await ui.pointer({ type: 'up', x: 1, y: 0, button: 'left' })
  await ui.pointer({ type: 'up', x: 1, y: 3, button: 'left' })
  expect(calls.at(-1)).toBe('clear')
  await ui.pointer({ type: 'up', x: 1, y: 0, button: 'left' })
  await ui.pointer({ type: 'up', x: 1, y: 5, button: 'left' })
  expect(await isOpen()).toBe(true)
  expect(calls.at(-1)).toBe('clear')
  expect((await ui.find({ type: 'Text', text: /Không theme/, in: 'shoo' }))?.text).toBe('● Không theme')
  await scene.unmount()
  await ui.unmount()
})

test('a mounted picker\'s props follow /swarm-board theme, both ways', async ($, on) => {
  quiet(on, true)
  mock.clock(on)
  themeCalls(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(beside('desktop'))
  expect((await ui.find({ type: 'Client' }))?.props.props).toMatchObject({ theme: 'cho-saigon' })
  await run($, 'theme none')
  expect((await ui.find({ type: 'Client' }))?.props.props).toMatchObject({ theme: 'none' })
  expect(await ui.find({ type: 'Text', text: '↔', in: 'shoo' })).toBeUndefined()
  await run($, 'theme saigon')
  expect((await ui.find({ type: 'Client' }))?.props.props).toMatchObject({ theme: 'cho-saigon' })
  expect(await ui.find({ type: 'Text', text: '↔', in: 'shoo' })).toBeTruthy()
  await ui.unmount()
})

test('in a narrow gutter the open list cuts its labels to fit', async ($, on) => {
  quiet(on, true)
  mock.clock(on)
  themeCalls(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const narrow = beside('desktop')
  const ui = await $.ui.mount({ ...narrow, props: { ...narrow.props, floatColumns: 8 } })
  expect((await ui.find({ type: 'Client' }))?.props.props).toMatchObject({ cols: 7 })
  await ui.pointer({ type: 'up', x: 1, y: 0, button: 'left' })
  const rows = (await ui.findAll({ type: 'Text', in: 'shoo' })).map(t => String((t as any).text)).filter(t => /^[●○]/.test(t))
  expect(rows).toEqual(['● Chợ S', '○ Milwa', '○ Milwa', '○ Không'])
  expect(rows.every(r => r.length <= 7)).toBe(true)
  await ui.unmount()
})

test('a refused theme clear does not break the pick: the reason shows in /swarm-board', async ($, on) => {
  quiet(on, true)
  mock.clock(on)
  on('theme.clear', () => { throw new Error('no clear here') })
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  expect(await run($, 'theme none')).toMatch(/^Theme: none/)
  expect(await run($, '')).toMatch(/clear failed/)
})

// ---------- milwaukee-lab ----------
test('labSvg(): a desk and role plate per slot; busy agents type at their desks, idle ones chat in the hall', () => {
  const idle = labSvg([])
  const busy = labSvg(SLOTS)
  const some = labSvg(['Lead', 'Coder 1', 'Reviewer 2', 'UX'])
  const walks = (['out', 'back'] as const).flatMap(shown => [labSvg([], shown), labSvg(SLOTS.slice(0, 4), shown, -40)])
  for (const svg of [idle, busy, some, ...walks]) {
    for (const name of SLOTS) expect(svg).toContain(`>${name}</text>`)
    expect(svg.match(/href="#ldk"/g)).toHaveLength(SLOTS.length)
    expect(svg).toContain('preserveAspectRatio="xMidYMid slice"') // sliced like the scene, so it sits on it
    expect(svg.match(/href="[^"]*"/g)?.every(h => /^href="#\w+"$/.test(h))).toBe(true)
    expect(/url\(|data:|<image|&#|<style|<\?|\\\\|xlink/.test(svg)).toBe(false)
  }
  const count = (svg: string, re: RegExp) => svg.match(re)?.length ?? 0
  expect(count(idle, /href="#lw\d"/g)).toBe(0)
  expect(count(idle, /href="#l[ib]\d"/g)).toBe(SLOTS.length)
  expect(count(busy, /href="#lw\d"/g)).toBe(SLOTS.length)
  expect(count(busy, /href="#l[ib]\d"/g)).toBe(0)
  expect(count(some, /href="#lw\d"/g)).toBe(4)
  expect(count(some, /href="#l[ib]\d"/g)).toBe(5)
  // the hall's offset moves the groups by the logo, not the nook's under the room
  const spots = (svg: string) => [...svg.matchAll(/<use x="(\d+)" y="(\d+)"/g)].map(([, x, y]) => `${x},${y}`)
  expect(spots(labSvg([], 'normal', -40)).slice(0, 4)).toEqual(['454,130', '466,127', '150,188', '162,192'])
  // while the chat's text appears the idle ones walk to their desks (one pose at the end each), and back to the hall
  for (const svg of walks) {
    expect(count(svg, /class="lr"/g)).toBe(count(svg, /<g transform="translate\(\d+,\d+\)"><g class="lm"/g))
    expect(count(svg, /class="lm"/g)).toBeGreaterThan(0)
  }
  expect(count(walks[0]!, /class="lr"[^>]*href="#li\d"/g)).toBe(SLOTS.length) // standing beside the desk, facing us
  // every drawing it uses is in every mode of the scene
  for (const shown of ['normal', 'out', 'back'] as const) {
    for (const theme of ['milwaukee-lab', 'milwaukee-lab-sidebar']) {
      const scene = backdropSvg(shown, null, theme).source
      for (const [, id] of (idle + busy + walks.join('')).matchAll(/href="#(\w+)"/g)) expect(scene).toContain(`id="${id}"`)
    }
  }
})

test('/swarm-board theme milwaukee wears the lab look, and its backdrop draws the agent room', async ($, on) => {
  const sets: ThemeSetArgs[] = []
  quiet(on, true)
  mock.clock(on)
  on('theme.set', (_, e) => (sets.push(e), { value: { isDrawn: true, requestId: 'r' } }) as never)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  for (const id of ['milwaukee', 'MIL', 'milwaukee-lab']) expect(await run($, `theme ${id}`)).toBe('Theme: milwaukee-lab (Milwaukee Lab) for this session.')
  expect(await run($, 'theme')).toContain('milwaukee-lab (Milwaukee Lab) ← current')
  const look = sets.at(-1)
  expect(look?.backdrop).toEqual({ scene: 'milwaukee-lab', glass: { blur: 0, opacity: 0 } })
  // the person's message wears the reply's shape on its own red plate, with black accents
  const mine = look?.style?.UserMessage as ThemeMessageRule[]
  expect(mine.length).toBe(4)
  for (const r of mine) {
    expect(r).toMatchObject({ backgroundColor: 'bg-user-message', color: 'text-user-message' })
    expect(r.fill?.vector?.paths[0]).toMatchObject({ color: 'bg-user-message' })
    expect(r.fill?.vector?.paths[1]).toMatchObject({ color: '#1c1c1c' })
  }
  expect(checkColors(look?.colors).filter(line => line.startsWith("Desktop won't paint"))).toEqual([])
  const scene = await $.ui.mount(backdrop('milwaukee-lab', 'desktop'))
  const svgs = await scene.findAll({ type: 'Svg' })
  expect(svgs).toHaveLength(1)
  for (const name of SLOTS) expect(String(svgs[0]?.props.source)).toContain(`>${name}</text>`)
  expect(String(svgs[0]?.props.source)).toContain('<path class="lg"') // the traced logo
  expect(String(svgs[0]?.props.alt)).toContain('a desk for each of the swarm\'s agents')
  // the crowd still clears the middle for the chat
  const shoo = await run($, 'shoo')
  expect(shoo).toBe('The middle is clear for 20 s.')
  expect(shoo).not.toMatch(/market|lab|stall|desk/i) // the same words for every theme
  expect(await shown(scene)).toBe('out')
  await scene.unmount()
  // cho-saigon's scene is not this session's: passed on
  const other = await $.ui.mount(backdrop('cho-saigon', 'desktop'))
  expect(await other.find({ type: 'Svg' })).toBeFalsy()
  await other.unmount()
})

test('the ▾ picker lists Milwaukee Lab and picks it', async ($, on) => {
  quiet(on, true)
  mock.clock(on)
  const calls = themeCalls(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(beside('desktop'))
  await ui.pointer({ type: 'up', x: 1, y: 0, button: 'left' })
  await ui.pointer({ type: 'up', x: 1, y: 1, button: 'left' })
  expect(calls).toEqual(['set cho-saigon', 'set milwaukee-lab'])
  expect((await ui.find({ type: 'Client' }))?.props.props).toMatchObject({ theme: 'milwaukee-lab' })
  expect(await ui.find({ type: 'Text', text: '↔', in: 'shoo' })).toBeTruthy()
  await ui.unmount()
})

test('on milwaukee-lab the swarm log\'s busy agents type at their desks and the idle ones chat in the hall; cho-saigon, milwaukee-lab, none in order', async ($, on) => {
  quiet(on, true)
  mock.clock(on)
  const calls = themeCalls(on)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  await run($, 'theme mil')
  const busy = Number((await run($, '')).match(/market: (\d+) busy/)?.[1])
  expect(busy).toBeGreaterThan(0)
  const scene = await $.ui.mount(backdrop('milwaukee-lab', 'desktop'))
  const source = String((await scene.findAll({ type: 'Svg' }))[0]?.props.source)
  expect(source.match(/href="#lw\d"/g)).toHaveLength(busy)
  expect(source.match(/href="#l[ib]\d"/g)).toHaveLength(SLOTS.length - busy)
  await scene.unmount()
  await run($, 'theme none')
  expect(calls).toEqual(['set cho-saigon', 'set milwaukee-lab', 'clear'])
  const gone = await $.ui.mount(backdrop('milwaukee-lab', 'desktop'))
  expect(await gone.find({ type: 'Svg' })).toBeFalsy()
  await gone.unmount()
})

test('milwaukee-lab-sidebar is the same lab for an open sidebar: its own scene, the same look, picked by id or mil-sidebar', async ($, on) => {
  const sets: ThemeSetArgs[] = []
  quiet(on, true)
  mock.clock(on)
  on('theme.set', (_, e) => (sets.push(e), { value: { isDrawn: true, requestId: 'r' } }) as never)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  expect(await run($, 'theme mil-sidebar')).toBe('Theme: milwaukee-lab-sidebar (Milwaukee Lab · sidebar) for this session.')
  expect(await run($, 'theme MILWAUKEE-LAB-SIDEBAR')).toMatch(/^Theme: milwaukee-lab-sidebar/)
  expect(sets.at(-1)?.backdrop).toEqual({ scene: 'milwaukee-lab-sidebar', glass: { blur: 0, opacity: 0 } })
  const side = await $.ui.mount(backdrop('milwaukee-lab-sidebar', 'desktop'))
  const source = String((await side.findAll({ type: 'Svg' }))[0]?.props.source)
  for (const name of SLOTS) expect(source).toContain(`>${name}</text>`)
  await side.unmount()
  // the even plan's scene is another theme's now: passed on
  const even = await $.ui.mount(backdrop('milwaukee-lab', 'desktop'))
  expect(await even.find({ type: 'Svg' })).toBeFalsy()
  await even.unmount()
  await run($, 'theme mil')
  expect(sets.at(-1)?.backdrop).toEqual({ scene: 'milwaukee-lab', glass: { blur: 0, opacity: 0 } })
  expect(sets.at(-1)?.colors).toEqual(sets.at(-2)?.colors)
  // the two plans differ: the even one centres the hall
  expect(backdropSvg('normal', null, 'milwaukee-lab').source).not.toBe(backdropSvg('normal', null, 'milwaukee-lab-sidebar').source)
})

// A reply-plate rule list (the lab's two kinds of message, the market's replies): up to 4 rounded plates, each with its own
// sticker; returns the stickers drawn, so a test can see them change.
function plates(list: unknown, who: 'assistant' | 'user') {
  const rules = list as ThemeMessageRule[]
  expect(Array.isArray(rules) && rules.length >= 1 && rules.length <= 4).toBe(true)
  // the plate and the corner band come first, then the sticker
  const drawn = rules.map(r => JSON.stringify(r.fill?.vector?.paths.slice(2)))
  expect(new Set(drawn).size).toBe(rules.length) // 4 different stickers
  for (const r of rules) {
    expect(r).toMatchObject({ backgroundColor: `bg-${who}-message`, color: `text-${who}-message` })
    const v = r.fill?.vector
    expect(v?.paths.length).toBeLessThanOrEqual(64)
    expect(v?.paths[0]).toMatchObject({ color: `bg-${who}-message` }) // the plate follows light and dark
    // over a backdrop the app drops the rule for its own colors on a see-through fill or a color under 3:1 against
    // the words (0.4.1 and 0.4.2 never drew on desktop): every raw color solid and at 3:1 against white and cream
    const lum = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
      .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((t, c, i) => t + c * [0.2126, 0.7152, 0.0722][i]!, 0)
    const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05) }
    for (const p of v!.paths) {
      const color = typeof p === 'object' ? p.color : undefined
      if (typeof color !== 'string' || !color.startsWith('#')) continue
      expect(color).toMatch(/^#[0-9a-f]{6}$/i)
      expect(Math.min(ratio(color, '#ffffff'), ratio(color, '#f3ead8'))).toBeGreaterThanOrEqual(3)
    }
    // the ranges $.theme.set holds a look to (the test kit's theme.set checks none): slices and paddings 0 to 48
    const slice = v?.slice as readonly number[]
    expect([...slice, r.paddingTop, r.paddingRight, r.paddingBottom, r.paddingLeft].every(n => n! >= 0 && n! <= 48)).toBe(true)
    const [top, right, bottom, left] = slice as [number, number, number, number]
    const [w, h] = v!.viewBox as readonly number[] as [number, number]
    // every sticker point stays inside the top-left slice, above the words
    for (const p of v!.paths.slice(2)) {
      const n = (p as { d: string }).d.match(/-?[\d.]+/g)!.map(Number)
      for (let j = 0; j < n.length; j += 2) {
        expect(n[j]! >= 0 && n[j]! <= left).toBe(true)
        expect(n[j + 1]! >= 0 && n[j + 1]! <= top && n[j + 1]! <= r.paddingTop!).toBe(true)
      }
    }
    // the corner band's every point (arcs by their end points) inside the right and bottom slices
    let x = 0, y = 0
    for (const [, cmd, args] of (v!.paths[1] as { d: string }).d.matchAll(/([MLHVAZ])([^MLHVAZ]*)/g)) {
      const n = args!.match(/-?[\d.]+/g)?.map(Number) ?? []
      if (cmd === 'H') x = n[0]!
      else if (cmd === 'V') y = n[0]!
      else if (cmd !== 'Z') [x, y] = n.slice(-2) as [number, number]
      expect(x >= w - right && y >= h - bottom).toBe(true)
    }
    // a one-line reply is still as tall as the top and bottom slices, and a one-word one (about 20 points of words) as
    // wide as the left and right slices, so neither squishes the corners
    expect(r.paddingTop! + 20 + r.paddingBottom!).toBeGreaterThanOrEqual(top + bottom)
    expect(r.paddingLeft! + 20 + r.paddingRight!).toBeGreaterThanOrEqual(left + right)
  }
  return drawn
}

test('the lab\'s messages: up to 4 rounded plates each, each with its own tool sticker, picked anew each time the look goes on', async ($, on) => {
  const sets: ThemeSetArgs[] = []
  quiet(on, true)
  mock.clock(on)
  on('theme.set', (_, e) => (sets.push(e), { value: { isDrawn: true, requestId: 'r' } }) as never)
  await $.session.start({ cwd: '/w/demo', surface: 'desktop', isInteractive: true })
  const stickers = new Set<string>()
  for (let i = 0; i < 6; i++) {
    await run($, i % 2 ? 'theme mil-sidebar' : 'theme mil')
    plates(sets.at(-1)?.style?.AssistantMessage, 'assistant').forEach(d => stickers.add(d))
    plates(sets.at(-1)?.style?.UserMessage, 'user')
  }
  expect(stickers.size).toBeGreaterThan(4) // not the same 4 every time
})
