export type Tokens = { input: number; output: number; cacheRead: number; cacheWrite: number }
export type SwarmTask = {
  id: string; type: string; agent: string; desc: string; status: string
  start: number; end: number | null; cost: number | null; model: string | null
  requestedBy: string; cwd: string; result?: string; brief?: string; tokens?: Tokens | null
  tuid?: string; waitedMs?: number
  // tp: the agent's transcript; stuck/silentMs: display only (it still runs and holds its slot)
  tp?: string; stuck?: boolean; silentMs?: number
}
export type SwarmAgent = {
  name: string; type: string; icon: string; status: 'idle' | 'busy'
  active: number; capacity: number; queued: number; current: string[]; model: string | null
  tasks: number; cost: number; lastUpdated: number | null
}
export type Snapshot = { agents: SwarmAgent[]; tasks: SwarmTask[]; at: number; source: string; error?: string }
// What the market crowd is doing: going about its day, clearing the middle for the chat, or coming back.
export type MarketMode = 'normal' | 'out' | 'back'
export type View = { tab: 'agents' | 'tasks'; filter: string; page: number; open: string | null }

declare module 'claude-code' {
  interface PluginState {
    // market: the busy slots for the agent market on the backdrop; null with no swarm log
    'swarm-board': { snapshot: Shaped<Snapshot>; view: Shaped<View>; market: Shaped<string[] | null>; mode: Shaped<MarketMode>
      // theme: this session's theme, an id from register.tsx's THEMES; every session starts on cho-saigon
      theme: Shaped<string> }
  }
}
