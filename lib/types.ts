export const LIFE_NODE_ID = "__life__"

// ── Core enumerations ─────────────────────────────────────────────────

export type NodeKind = "root" | "area" | "habit" | "metric" | "task"
export type HabitUnit = "boolean" | "%" | "minutes" | "hours" | "days" | "custom"
export type FrequencyPeriod = "day" | "week" | "month"
export type TaskStatus = "not_started" | "in_progress" | "complete" | "cancelled"
export type Trajectory = "improving" | "stagnating" | "declining" | "unknown"
export type EnergyLevel = "low" | "medium" | "high"

// ── Supporting types ──────────────────────────────────────────────────

export type ScalarState = number | string
export type ObjectState = Record<string, number | string | boolean | null>
export type NodeState = ScalarState | ObjectState

export interface ResourceConsumption {
  timeHoursPerWeek?: number
  energyLevel?: EnergyLevel
  money?: number
}

// ── Node ──────────────────────────────────────────────────────────────

export interface Node {
  id: string
  name: string
  description?: string
  currentState?: NodeState
  targetState?: NodeState
  // healthScore is an internal cache — auto-computed, never set by users directly
  healthScore: number
  weight: number
  trajectory: Trajectory
  resourceConsumption: ResourceConsumption
  parentId?: string
  childIds: string[]
  dependencyIds: string[]
  dependentIds: string[]
  tags?: string[]
  posX: number
  posY: number

  kind: NodeKind

  // habit
  unit?: HabitUnit
  customUnit?: string
  targetFrequency?: number
  frequencyPeriod?: FrequencyPeriod

  // metric
  startValue?: number
  targetValue?: number

  // task
  status?: TaskStatus
  completion?: number
  deadline?: string

  createdAt: string
  updatedAt: string
}

export interface NodeStore {
  nodes: Record<string, Node>
}

export type CreateNodeInput = {
  name: string
  description?: string
  currentState?: NodeState
  targetState?: NodeState
  weight?: number
  trajectory?: Trajectory
  resourceConsumption?: ResourceConsumption
  parentId?: string
  dependencyIds?: string[]
  tags?: string[]
  posX?: number
  posY?: number
  kind?: NodeKind
  unit?: HabitUnit
  customUnit?: string
  targetFrequency?: number
  frequencyPeriod?: FrequencyPeriod
  startValue?: number
  targetValue?: number
  status?: TaskStatus
  completion?: number
  deadline?: string
}

export type UpdateNodeInput = Partial<CreateNodeInput>

export interface EnrichedNode extends Node {
  computedHealthScore: number
  computedTrajectory: Trajectory
  computedResourceConsumption: ResourceConsumption
}

export interface GraphSummary {
  roots: EnrichedNode[]
  criticalPath: EnrichedNode[]
  totalNodes: number
  overallHealth: number
}

// ── Entries ───────────────────────────────────────────────────────────

export interface Entry {
  id: string
  nodeId: string
  value: string | number | boolean
  note?: string
  timestamp: number
}

export type CreateEntryInput = {
  nodeId: string
  value: string | number | boolean
  note?: string
}

// ── AI chat operations ────────────────────────────────────────────────

export type AiCreateNodeOp = {
  op: "create_node"
  name: string
  kind: NodeKind
  parentId?: string
  parentName?: string
  description?: string
  weight?: number
  unit?: HabitUnit
  customUnit?: string
  targetFrequency?: number
  frequencyPeriod?: FrequencyPeriod
  startValue?: number
  targetValue?: number
  status?: TaskStatus
  completion?: number
  deadline?: string
  currentState?: string | number
  targetState?: string | number
  tags?: string[]
  trajectory?: Trajectory
  resourceConsumption?: ResourceConsumption
}

export type AiUpdateNodeOp = {
  op: "update_node"
  nodeId?: string
  nodeName?: string
  name?: string
  description?: string
  kind?: NodeKind
  weight?: number
  parentId?: string
  unit?: HabitUnit
  customUnit?: string
  targetFrequency?: number
  frequencyPeriod?: FrequencyPeriod
  startValue?: number
  targetValue?: number
  status?: TaskStatus
  completion?: number
  deadline?: string
  currentState?: string | number
  targetState?: string | number
  tags?: string[]
  trajectory?: Trajectory
  resourceConsumption?: ResourceConsumption
}

export type AiLogEntryOp = {
  op: "log_entry"
  nodeId?: string
  nodeName?: string
  value: string | number | boolean
  note?: string
}

export type AiDeleteNodeOp = {
  op: "delete_node"
  nodeId?: string
  nodeName?: string
}

export type AiOperation = AiCreateNodeOp | AiUpdateNodeOp | AiLogEntryOp | AiDeleteNodeOp

export interface AiChatResponse {
  message: string
  operations: AiOperation[]
}

export interface ChatMessage {
  id: string
  role: "user" | "assistant"
  content: string
  operations?: AiOperation[]
  opsState?: "pending" | "applied" | "skipped"
}

export interface Chat {
  id: string
  title: string
  parentId?: string | null
  parentName?: string | null
  messages: ChatMessage[]
  createdAt: string
  updatedAt: string
}
