export type Tokens = { input: number; output: number; cacheRead: number; cacheWrite: number }
export type SwarmTask = {
  id: string; type: string; agent: string; desc: string; status: string
  start: number; end: number | null; cost: number | null; model: string | null
  requestedBy: string; cwd: string; result?: string; brief?: string; tokens?: Tokens | null
  tuid?: string; waitedMs?: number
}
export type SwarmAgent = {
  name: string; type: string; icon: string; status: 'idle' | 'busy'
  active: number; capacity: number; queued: number; current: string[]; model: string | null
  tasks: number; cost: number; lastUpdated: number | null
}
export type Snapshot = { agents: SwarmAgent[]; tasks: SwarmTask[]; at: number; source: string; error?: string }
export type View = { tab: 'agents' | 'tasks'; filter: string; page: number; open: string | null }

declare module 'claude-code' {
  interface PluginState {
    'swarm-board': { snapshot: Shaped<Snapshot>; view: Shaped<View> }
  }
}
