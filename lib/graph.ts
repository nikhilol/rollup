import type {
  Node,
  NodeStore,
  Trajectory,
  ResourceConsumption,
  EnrichedNode,
  GraphSummary,
} from "@/lib/types"
import { LIFE_NODE_ID } from "@/lib/types"

export function injectLifeNode(store: NodeStore): NodeStore {
  const allNodes = Object.values(store.nodes)
  const rootIds = allNodes.filter((n) => !n.parentId).map((n) => n.id)
  const now = new Date().toISOString()

  const lifeNode: Node = {
    id: LIFE_NODE_ID,
    name: "Life",
    healthScore: 50,
    weight: 1,
    trajectory: "unknown",
    resourceConsumption: {},
    childIds: rootIds,
    dependencyIds: [],
    dependentIds: [],
    posX: 0,
    posY: 0,
    kind: "root",
    createdAt: now,
    updatedAt: now,
  }

  const updatedNodes: Record<string, Node> = { [LIFE_NODE_ID]: lifeNode }
  for (const node of allNodes) {
    updatedNodes[node.id] = node.parentId ? node : { ...node, parentId: LIFE_NODE_ID }
  }

  return { nodes: updatedNodes }
}

const CRITICAL_PATH_HEALTH_THRESHOLD = 40
const CRITICAL_PATH_MIN_DEPENDENTS = 2

export function detectCycle(
  startId: string,
  targetId: string,
  edgeField: "childIds" | "dependencyIds",
  store: NodeStore
): boolean {
  const visited = new Set<string>()
  const stack = [targetId]
  while (stack.length > 0) {
    const current = stack.pop()!
    if (current === startId) return true
    if (visited.has(current)) continue
    visited.add(current)
    const node = store.nodes[current]
    if (!node) continue
    for (const id of node[edgeField]) stack.push(id)
  }
  return false
}

function taskHealthScore(node: Node): number {
  switch (node.status) {
    case "complete":    return 100
    case "in_progress": return 50 + Math.round((node.completion ?? 0) / 2)
    case "cancelled":   return node.healthScore // caller excludes cancelled from rollup
    case "not_started":
    default:            return 25
  }
}

export function computeHealthScore(
  nodeId: string,
  store: NodeStore,
  memo: Map<string, number> = new Map(),
  visiting: Set<string> = new Set()
): number {
  if (memo.has(nodeId)) return memo.get(nodeId)!
  const node = store.nodes[nodeId]
  if (!node) return 0

  // Metric nodes always derive score from their own value — even with children.
  // Children contribute trajectory (momentum) but not the outcome measurement.
  if (node.kind === "metric" && node.targetValue != null) {
    const raw = node.currentState
    const current = typeof raw === "number" ? raw : typeof raw === "string" ? parseFloat(raw) : NaN
    let score: number
    if (!isNaN(current)) {
      const start = node.startValue ?? 0
      const target = node.targetValue
      const range = target - start
      score = range === 0 ? node.healthScore : Math.min(Math.max(Math.round(((current - start) / range) * 100), 0), 100)
    } else {
      score = node.healthScore
    }
    memo.set(nodeId, score)
    return score
  }

  if (node.childIds.length === 0) {
    const score = node.kind === "task" ? taskHealthScore(node) : node.healthScore
    memo.set(nodeId, score)
    return score
  }

  if (visiting.has(nodeId)) return node.healthScore
  visiting.add(nodeId)

  const children = node.childIds
    .map((id) => store.nodes[id])
    .filter(Boolean) as Node[]

  // Exclude cancelled tasks from area health rollup
  const activeChildren = children.filter(
    (c) => !(c.kind === "task" && c.status === "cancelled")
  )

  const totalWeight = activeChildren.reduce((sum, c) => sum + (c.weight || 1), 0)
  let score: number

  if (totalWeight === 0) {
    const sum = activeChildren.reduce(
      (s, c) => s + computeHealthScore(c.id, store, memo, visiting),
      0
    )
    score = activeChildren.length > 0 ? sum / activeChildren.length : node.healthScore
  } else {
    const weightedSum = activeChildren.reduce((s, c) => {
      return s + computeHealthScore(c.id, store, memo, visiting) * (c.weight || 1)
    }, 0)
    score = weightedSum / totalWeight
  }

  visiting.delete(nodeId)
  memo.set(nodeId, score)
  return score
}

export function computeTrajectory(
  nodeId: string,
  store: NodeStore
): Trajectory {
  const node = store.nodes[nodeId]
  if (!node) return "unknown"
  if (node.childIds.length === 0) return node.trajectory

  const children = node.childIds
    .map((id) => store.nodes[id])
    .filter(Boolean) as Node[]

  const trajectories = children.map((c) => computeTrajectory(c.id, store))
  const counts = { improving: 0, declining: 0, stagnating: 0, unknown: 0 }
  for (const t of trajectories) counts[t]++

  const total = trajectories.length
  if (counts.improving / total > 0.5) return "improving"
  if (counts.declining / total > 0.5) return "declining"
  if (counts.unknown > 0 && counts.improving === 0 && counts.declining === 0)
    return "unknown"
  return "stagnating"
}

export function computeResourceConsumption(
  nodeId: string,
  store: NodeStore
): ResourceConsumption {
  const node = store.nodes[nodeId]
  if (!node) return {}
  if (node.childIds.length === 0) return node.resourceConsumption

  const children = node.childIds
    .map((id) => store.nodes[id])
    .filter(Boolean) as Node[]

  return children.reduce<ResourceConsumption>(
    (acc, child) => {
      const childRes = computeResourceConsumption(child.id, store)
      return {
        timeHoursPerWeek:
          (acc.timeHoursPerWeek ?? 0) + (childRes.timeHoursPerWeek ?? 0),
        money: (acc.money ?? 0) + (childRes.money ?? 0),
        energyLevel: maxEnergy(acc.energyLevel, childRes.energyLevel),
      }
    },
    { timeHoursPerWeek: 0, money: 0, energyLevel: undefined }
  )
}

function maxEnergy(
  a: ResourceConsumption["energyLevel"],
  b: ResourceConsumption["energyLevel"]
): ResourceConsumption["energyLevel"] {
  const rank = { low: 1, medium: 2, high: 3 }
  if (!a) return b
  if (!b) return a
  return rank[a] >= rank[b] ? a : b
}

export function enrichNode(node: Node, store: NodeStore): EnrichedNode {
  const memo = new Map<string, number>()
  return {
    ...node,
    computedHealthScore: computeHealthScore(node.id, store, memo),
    computedTrajectory: computeTrajectory(node.id, store),
    computedResourceConsumption: computeResourceConsumption(node.id, store),
  }
}

export function computeCriticalPath(store: NodeStore): string[] {
  const memo = new Map<string, number>()
  return Object.values(store.nodes)
    .filter(
      (node) =>
        computeHealthScore(node.id, store, memo) < CRITICAL_PATH_HEALTH_THRESHOLD &&
        node.dependentIds.length >= CRITICAL_PATH_MIN_DEPENDENTS
    )
    .map((node) => node.id)
}

export function computeGraphSummary(store: NodeStore): GraphSummary {
  const memo = new Map<string, number>()
  const allNodes = Object.values(store.nodes)
  const roots = allNodes.filter((n) => !n.parentId)
  const enrichedRoots = roots.map((n) => enrichNode(n, store))

  const criticalIds = computeCriticalPath(store)
  const criticalPath = criticalIds.map((id) => enrichNode(store.nodes[id], store))

  const totalWeight = roots.reduce((s, n) => s + (n.weight || 1), 0)
  const overallHealth =
    totalWeight === 0 || roots.length === 0
      ? 0
      : roots.reduce((s, n) => {
          return s + computeHealthScore(n.id, store, memo) * (n.weight || 1)
        }, 0) / totalWeight

  return {
    roots: enrichedRoots,
    criticalPath,
    totalNodes: allNodes.length,
    overallHealth,
  }
}
