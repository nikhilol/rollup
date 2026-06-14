import { describe, it, expect } from "vitest"
import {
  detectCycle,
  computeHealthScore,
  computeTrajectory,
  computeResourceConsumption,
  enrichNode,
  computeCriticalPath,
  computeGraphSummary,
} from "@/lib/graph"
import type { Node, NodeStore } from "@/lib/types"

// ── Helpers ───────────────────────────────────────────────────────────

let _idCounter = 0
function uid() {
  return `node-${++_idCounter}`
}

function makeNode(overrides: Partial<Node> = {}): Node {
  return {
    id: uid(),
    name: "Test Node",
    healthScore: 50,
    weight: 1,
    trajectory: "unknown",
    resourceConsumption: {},
    childIds: [],
    dependencyIds: [],
    dependentIds: [],
    posX: 0,
    posY: 0,
    kind: "area",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  }
}

function makeStore(...nodes: Node[]): NodeStore {
  return { nodes: Object.fromEntries(nodes.map((n) => [n.id, n])) }
}

// ── detectCycle ───────────────────────────────────────────────────────

describe("detectCycle", () => {
  it("returns false when there is no path from target back to start", () => {
    const a = makeNode({ id: "a", childIds: ["b"] })
    const b = makeNode({ id: "b", childIds: [] })
    const store = makeStore(a, b)
    expect(detectCycle("a", "b", "childIds", store)).toBe(false)
  })

  it("detects a direct cycle (a → b, b → a)", () => {
    const a = makeNode({ id: "a", childIds: ["b"] })
    const b = makeNode({ id: "b", childIds: ["a"] })
    const store = makeStore(a, b)
    expect(detectCycle("a", "b", "childIds", store)).toBe(true)
  })

  it("detects an indirect cycle (a → b → c → a)", () => {
    const a = makeNode({ id: "a", childIds: ["b"] })
    const b = makeNode({ id: "b", childIds: ["c"] })
    const c = makeNode({ id: "c", childIds: ["a"] })
    const store = makeStore(a, b, c)
    expect(detectCycle("a", "b", "childIds", store)).toBe(true)
  })

  it("handles a missing node in the chain without throwing", () => {
    const a = makeNode({ id: "a", childIds: ["missing"] })
    const store = makeStore(a)
    expect(detectCycle("a", "missing", "childIds", store)).toBe(false)
  })

  it("works on dependencyIds edge field", () => {
    const a = makeNode({ id: "a", dependencyIds: ["b"] })
    const b = makeNode({ id: "b", dependencyIds: ["a"] })
    const store = makeStore(a, b)
    expect(detectCycle("a", "b", "dependencyIds", store)).toBe(true)
  })
})

// ── computeHealthScore ────────────────────────────────────────────────

describe("computeHealthScore — leaf nodes", () => {
  it("returns the node's own healthScore for a plain leaf", () => {
    const node = makeNode({ healthScore: 72, childIds: [] })
    expect(computeHealthScore(node.id, makeStore(node))).toBe(72)
  })

  it("returns 0 for an unknown node id", () => {
    expect(computeHealthScore("nonexistent", makeStore())).toBe(0)
  })

  it("task complete → 100", () => {
    const node = makeNode({ kind: "task", status: "complete", childIds: [] })
    expect(computeHealthScore(node.id, makeStore(node))).toBe(100)
  })

  it("task not_started → 25", () => {
    const node = makeNode({ kind: "task", status: "not_started", childIds: [] })
    expect(computeHealthScore(node.id, makeStore(node))).toBe(25)
  })

  it("task in_progress with no completion → 50", () => {
    const node = makeNode({ kind: "task", status: "in_progress", completion: 0, childIds: [] })
    expect(computeHealthScore(node.id, makeStore(node))).toBe(50)
  })

  it("task in_progress with 60% completion → 80", () => {
    const node = makeNode({ kind: "task", status: "in_progress", completion: 60, childIds: [] })
    expect(computeHealthScore(node.id, makeStore(node))).toBe(80)
  })

  it("task in_progress with 100% completion → 100", () => {
    const node = makeNode({ kind: "task", status: "in_progress", completion: 100, childIds: [] })
    expect(computeHealthScore(node.id, makeStore(node))).toBe(100)
  })

  it("task cancelled falls back to stored healthScore", () => {
    const node = makeNode({ kind: "task", status: "cancelled", healthScore: 33, childIds: [] })
    expect(computeHealthScore(node.id, makeStore(node))).toBe(33)
  })

  it("metric with targetValue computes progress from start", () => {
    // 50% of the way from 0 → 100
    const node = makeNode({
      kind: "metric",
      startValue: 0,
      targetValue: 100,
      currentState: 50,
      childIds: [],
    })
    expect(computeHealthScore(node.id, makeStore(node))).toBe(50)
  })

  it("metric clamped to 0 when below startValue", () => {
    const node = makeNode({
      kind: "metric",
      startValue: 10,
      targetValue: 100,
      currentState: 5,
      childIds: [],
    })
    expect(computeHealthScore(node.id, makeStore(node))).toBe(0)
  })

  it("metric clamped to 100 when above targetValue", () => {
    const node = makeNode({
      kind: "metric",
      startValue: 0,
      targetValue: 100,
      currentState: 150,
      childIds: [],
    })
    expect(computeHealthScore(node.id, makeStore(node))).toBe(100)
  })

  it("metric with targetValue == startValue falls back to stored healthScore", () => {
    const node = makeNode({
      kind: "metric",
      startValue: 50,
      targetValue: 50,
      currentState: 50,
      healthScore: 42,
      childIds: [],
    })
    expect(computeHealthScore(node.id, makeStore(node))).toBe(42)
  })

  it("metric with string currentState that parses as a number", () => {
    const node = makeNode({
      kind: "metric",
      startValue: 0,
      targetValue: 200,
      currentState: "100",
      childIds: [],
    })
    expect(computeHealthScore(node.id, makeStore(node))).toBe(50)
  })

  it("metric without targetValue falls back to stored healthScore", () => {
    const node = makeNode({ kind: "metric", currentState: 80, healthScore: 60, childIds: [] })
    expect(computeHealthScore(node.id, makeStore(node))).toBe(60)
  })
})

describe("computeHealthScore — parent rollup", () => {
  it("averages equal-weight children", () => {
    const c1 = makeNode({ healthScore: 80, childIds: [] })
    const c2 = makeNode({ healthScore: 40, childIds: [] })
    const parent = makeNode({ childIds: [c1.id, c2.id] })
    const store = makeStore(parent, c1, c2)
    expect(computeHealthScore(parent.id, store)).toBe(60)
  })

  it("respects child weights", () => {
    const c1 = makeNode({ healthScore: 80, weight: 3, childIds: [] })
    const c2 = makeNode({ healthScore: 20, weight: 1, childIds: [] })
    const parent = makeNode({ childIds: [c1.id, c2.id] })
    const store = makeStore(parent, c1, c2)
    // (80*3 + 20*1) / 4 = 260/4 = 65
    expect(computeHealthScore(parent.id, store)).toBe(65)
  })

  it("excludes cancelled tasks from the rollup", () => {
    const active = makeNode({ healthScore: 70, childIds: [] })
    const cancelled = makeNode({ kind: "task", status: "cancelled", healthScore: 10, childIds: [] })
    const parent = makeNode({ childIds: [active.id, cancelled.id] })
    const store = makeStore(parent, active, cancelled)
    // Only 'active' counts → 70
    expect(computeHealthScore(parent.id, store)).toBe(70)
  })

  it("returns parent's own healthScore when all children are cancelled", () => {
    const c = makeNode({ kind: "task", status: "cancelled", healthScore: 0, childIds: [] })
    const parent = makeNode({ healthScore: 55, childIds: [c.id] })
    const store = makeStore(parent, c)
    expect(computeHealthScore(parent.id, store)).toBe(55)
  })

  it("propagates through multiple levels (grandparent → parent → leaf)", () => {
    const leaf = makeNode({ kind: "task", status: "complete", childIds: [] })
    const mid = makeNode({ childIds: [leaf.id] })
    const root = makeNode({ childIds: [mid.id] })
    const store = makeStore(root, mid, leaf)
    expect(computeHealthScore(root.id, store)).toBe(100)
  })

  it("does not infinite-loop on a cyclic store (visiting guard)", () => {
    const a = makeNode({ id: "cycle-a", childIds: ["cycle-b"], healthScore: 50 })
    const b = makeNode({ id: "cycle-b", childIds: ["cycle-a"], healthScore: 50 })
    const store = makeStore(a, b)
    expect(() => computeHealthScore("cycle-a", store)).not.toThrow()
  })
})

// ── computeTrajectory ─────────────────────────────────────────────────

describe("computeTrajectory", () => {
  it("returns node's own trajectory for a leaf", () => {
    const node = makeNode({ trajectory: "improving", childIds: [] })
    expect(computeTrajectory(node.id, makeStore(node))).toBe("improving")
  })

  it("returns unknown for a missing node", () => {
    expect(computeTrajectory("ghost", makeStore())).toBe("unknown")
  })

  it("majority improving → improving", () => {
    const c1 = makeNode({ trajectory: "improving", childIds: [] })
    const c2 = makeNode({ trajectory: "improving", childIds: [] })
    const c3 = makeNode({ trajectory: "declining", childIds: [] })
    const p = makeNode({ childIds: [c1.id, c2.id, c3.id] })
    expect(computeTrajectory(p.id, makeStore(p, c1, c2, c3))).toBe("improving")
  })

  it("majority declining → declining", () => {
    const c1 = makeNode({ trajectory: "declining", childIds: [] })
    const c2 = makeNode({ trajectory: "declining", childIds: [] })
    const c3 = makeNode({ trajectory: "improving", childIds: [] })
    const p = makeNode({ childIds: [c1.id, c2.id, c3.id] })
    expect(computeTrajectory(p.id, makeStore(p, c1, c2, c3))).toBe("declining")
  })

  it("all unknown with no clear trend → unknown", () => {
    const c1 = makeNode({ trajectory: "unknown", childIds: [] })
    const c2 = makeNode({ trajectory: "unknown", childIds: [] })
    const p = makeNode({ childIds: [c1.id, c2.id] })
    expect(computeTrajectory(p.id, makeStore(p, c1, c2))).toBe("unknown")
  })

  it("mixed with no majority → stagnating", () => {
    const c1 = makeNode({ trajectory: "improving", childIds: [] })
    const c2 = makeNode({ trajectory: "declining", childIds: [] })
    const p = makeNode({ childIds: [c1.id, c2.id] })
    expect(computeTrajectory(p.id, makeStore(p, c1, c2))).toBe("stagnating")
  })

  it("all stagnating → stagnating", () => {
    const c1 = makeNode({ trajectory: "stagnating", childIds: [] })
    const c2 = makeNode({ trajectory: "stagnating", childIds: [] })
    const p = makeNode({ childIds: [c1.id, c2.id] })
    expect(computeTrajectory(p.id, makeStore(p, c1, c2))).toBe("stagnating")
  })
})

// ── computeResourceConsumption ────────────────────────────────────────

describe("computeResourceConsumption", () => {
  it("returns empty object for a missing node", () => {
    expect(computeResourceConsumption("ghost", makeStore())).toEqual({})
  })

  it("returns leaf's own resource consumption", () => {
    const node = makeNode({
      resourceConsumption: { timeHoursPerWeek: 5, energyLevel: "medium", money: 100 },
      childIds: [],
    })
    expect(computeResourceConsumption(node.id, makeStore(node))).toEqual({
      timeHoursPerWeek: 5,
      energyLevel: "medium",
      money: 100,
    })
  })

  it("sums time and money across children", () => {
    const c1 = makeNode({ resourceConsumption: { timeHoursPerWeek: 3, money: 50 }, childIds: [] })
    const c2 = makeNode({ resourceConsumption: { timeHoursPerWeek: 7, money: 150 }, childIds: [] })
    const parent = makeNode({ childIds: [c1.id, c2.id] })
    const result = computeResourceConsumption(parent.id, makeStore(parent, c1, c2))
    expect(result.timeHoursPerWeek).toBe(10)
    expect(result.money).toBe(200)
  })

  it("picks the highest energy level (low < medium < high)", () => {
    const c1 = makeNode({ resourceConsumption: { energyLevel: "low" }, childIds: [] })
    const c2 = makeNode({ resourceConsumption: { energyLevel: "high" }, childIds: [] })
    const parent = makeNode({ childIds: [c1.id, c2.id] })
    const result = computeResourceConsumption(parent.id, makeStore(parent, c1, c2))
    expect(result.energyLevel).toBe("high")
  })

  it("handles children with no energy level set", () => {
    const c1 = makeNode({ resourceConsumption: { energyLevel: "medium" }, childIds: [] })
    const c2 = makeNode({ resourceConsumption: {}, childIds: [] })
    const parent = makeNode({ childIds: [c1.id, c2.id] })
    const result = computeResourceConsumption(parent.id, makeStore(parent, c1, c2))
    expect(result.energyLevel).toBe("medium")
  })

  it("returns zero sums when children have no resource consumption fields", () => {
    const c1 = makeNode({ resourceConsumption: {}, childIds: [] })
    const c2 = makeNode({ resourceConsumption: {}, childIds: [] })
    const parent = makeNode({ childIds: [c1.id, c2.id] })
    const result = computeResourceConsumption(parent.id, makeStore(parent, c1, c2))
    expect(result.timeHoursPerWeek).toBe(0)
    expect(result.money).toBe(0)
  })
})

// ── enrichNode ────────────────────────────────────────────────────────

describe("enrichNode", () => {
  it("attaches all three computed fields", () => {
    const leaf = makeNode({
      kind: "task",
      status: "complete",
      trajectory: "improving",
      resourceConsumption: { timeHoursPerWeek: 2, energyLevel: "low" },
      childIds: [],
    })
    const store = makeStore(leaf)
    const enriched = enrichNode(leaf, store)
    expect(enriched.computedHealthScore).toBe(100)
    expect(enriched.computedTrajectory).toBe("improving")
    expect(enriched.computedResourceConsumption.timeHoursPerWeek).toBe(2)
  })

  it("preserves all original node fields", () => {
    const node = makeNode({ name: "My Node", healthScore: 42 })
    const enriched = enrichNode(node, makeStore(node))
    expect(enriched.name).toBe("My Node")
    expect(enriched.healthScore).toBe(42)
  })
})

// ── computeCriticalPath ───────────────────────────────────────────────

describe("computeCriticalPath", () => {
  it("returns empty array when store is empty", () => {
    expect(computeCriticalPath({ nodes: {} })).toEqual([])
  })

  it("returns nodes with health < 40 and dependentIds.length >= 2", () => {
    const critical = makeNode({ healthScore: 30, dependentIds: ["x", "y"], childIds: [] })
    const healthy = makeNode({ healthScore: 80, dependentIds: ["x", "y"], childIds: [] })
    const lowDeps = makeNode({ healthScore: 20, dependentIds: ["x"], childIds: [] })
    const store = makeStore(critical, healthy, lowDeps)
    const result = computeCriticalPath(store)
    expect(result).toContain(critical.id)
    expect(result).not.toContain(healthy.id)
    expect(result).not.toContain(lowDeps.id)
  })
})

// ── computeGraphSummary ───────────────────────────────────────────────

describe("computeGraphSummary", () => {
  it("returns zeros/empty for an empty store", () => {
    const summary = computeGraphSummary({ nodes: {} })
    expect(summary.totalNodes).toBe(0)
    expect(summary.overallHealth).toBe(0)
    expect(summary.roots).toHaveLength(0)
    expect(summary.criticalPath).toHaveLength(0)
  })

  it("totalNodes counts all nodes regardless of hierarchy", () => {
    const a = makeNode()
    const b = makeNode()
    const summary = computeGraphSummary(makeStore(a, b))
    expect(summary.totalNodes).toBe(2)
  })

  it("roots contains only nodes without a parentId", () => {
    const root = makeNode({ childIds: [] })
    const child = makeNode({ parentId: root.id, childIds: [] })
    const store = makeStore(root, child)
    const summary = computeGraphSummary(store)
    const rootIds = summary.roots.map((n) => n.id)
    expect(rootIds).toContain(root.id)
    expect(rootIds).not.toContain(child.id)
  })

  it("overallHealth is weighted average of root health scores", () => {
    // root1: weight 1, task complete → 100
    // root2: weight 1, task not_started → 25
    const r1 = makeNode({ kind: "task", status: "complete", weight: 1, childIds: [] })
    const r2 = makeNode({ kind: "task", status: "not_started", weight: 1, childIds: [] })
    const summary = computeGraphSummary(makeStore(r1, r2))
    expect(summary.overallHealth).toBe(62.5)
  })

  it("overallHealth respects root weights", () => {
    const r1 = makeNode({ healthScore: 100, weight: 3, childIds: [] })
    const r2 = makeNode({ healthScore: 0, weight: 1, childIds: [] })
    const summary = computeGraphSummary(makeStore(r1, r2))
    // (100*3 + 0*1) / 4 = 75
    expect(summary.overallHealth).toBe(75)
  })

  it("enriches roots with computed fields", () => {
    const child = makeNode({ kind: "task", status: "complete", childIds: [] })
    const root = makeNode({ childIds: [child.id] })
    const store = makeStore(root, child)
    const summary = computeGraphSummary(store)
    const enrichedRoot = summary.roots[0]
    expect(enrichedRoot.computedHealthScore).toBe(100)
  })
})
