import { expect, test } from 'claude-code/testing'

const NOW = 1_800_000_000_000
const LOG = [
  { ts: NOW - 60_000, ev: 'lead_start', sid: 's1', cwd: '/w/demo', type: 'lead', prompt: 'Add multiply to calc.js', user: 'shiba' },
  { ts: NOW - 55_000, ev: 'dispatch', sid: 's1', type: 'coder', desc: 'Add multiply', brief: 'Goal: add multiply' },
  { ts: NOW - 54_000, ev: 'agent_start', sid: 's1', cwd: '/w/demo', aid: 'a1', type: 'coder' },
  { ts: NOW - 30_000, ev: 'agent_stop', sid: 's1', aid: 'a1', type: 'coder', last: 'Status: completed', cost: 0.21, model: 'claude-opus-5-5' },
  { ts: NOW - 29_000, ev: 'dispatch', sid: 's1', tuid: 'tu1', type: 'coder', desc: 'Second slice' },
  { ts: NOW - 28_000, ev: 'agent_start', sid: 's1', cwd: '/w/demo', aid: 'a2', type: 'coder' },
  { ts: NOW - 27_000, ev: 'dispatch', sid: 's1', type: 'coder', desc: 'Third slice' },
  { ts: NOW - 26_000, ev: 'agent_start', sid: 's1', cwd: '/w/demo', aid: 'a3', type: 'coder' },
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
  on('fs.stat', () => ({ value: { size: LOG.length, mtimeMs: 1, kind: 'file', isLink: false } }))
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

const engine = (on: any) => {
  on('command.register', () => ({ value: { command: 'swarm-board' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('clock.now', () => ({ value: NOW }))
  on('clock.every', () => ({ value: undefined }))
  on('env.get', (_: unknown, e: any) => ({ value: e.name === 'HOME' ? '/home/me' : undefined }))
  on('fs.stat', () => ({ value: { size: LOG.length, mtimeMs: 1, kind: 'file', isLink: false } }))
  on('fs.read', () => ({ value: LOG }))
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
    let ui = await $.ui.mount(toolUse(surface, 'Agent', 'tu1', { subagent_type: 'coder', description: 'Second slice' }))
    expect((await ui.find({ type: 'Text', text: /Coder/ }))?.text).toBe('Coder 1')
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
    expect((await ui.find({ type: 'Text', text: /Second slice/ }))?.text).toBe('● Coder 1 · Second slice · 28s')
    expect((await ui.find({ type: 'Text', text: /Third slice/ }))?.text).toBe('● Coder 2 · Third slice · 26s')
    expect(await ui.find({ type: 'Text', text: /Add multiply/ })).toBeFalsy()
    await ui.unmount()
  }
})
