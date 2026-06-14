import { describe, it, expect, vi } from "vitest"
import { filterVisible, buildRFElements, applyDagreLayout, getDescendantIds } from "@/lib/flowUtils"
import type { EnrichedNode } from "@/lib/types"

// ── Helpers ───────────────────────────────────────────────────────────

let _counter = 0
function uid() {
  return `fn-${++_counter}`
}

function makeEnriched(overrides: Partial<EnrichedNode> = {}): EnrichedNode {
  const id = overrides.id ?? uid()
  return {
    id,
    name: "Node",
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
    computedHealthScore: 50,
    computedTrajectory: "unknown",
    computedResourceConsumption: {},
    ...overrides,
  }
}

function byId(nodes: EnrichedNode[]): Record<string, EnrichedNode> {
  return Object.fromEntries(nodes.map((n) => [n.id, n]))
}

// ── filterVisible ─────────────────────────────────────────────────────

describe("filterVisible — no selection", () => {
  it("shows all nodes when there is no filter", () => {
    const gcId = uid()
    const cId = uid()
    const rId = uid()
    const grandchild = makeEnriched({ id: gcId, parentId: cId, childIds: [] })
    const child = makeEnriched({ id: cId, parentId: rId, childIds: [gcId] })
    const root = makeEnriched({ id: rId, childIds: [cId] })
    const all = [root, child, grandchild]
    const result = filterVisible(all, byId(all), null)
    const ids = result.map((n) => n.id)
    // All three levels must be visible — regression for the initial-load bug
    expect(ids).toContain(rId)
    expect(ids).toContain(cId)
    expect(ids).toContain(gcId)
  })

  it("returns every node in the list, including deep descendants", () => {
    const nodes = Array.from({ length: 5 }, () => makeEnriched({ childIds: [] }))
    const result = filterVisible(nodes, byId(nodes), null)
    expect(result).toHaveLength(nodes.length)
  })
})

describe("filterVisible — with selection", () => {
  it("always includes the selected node itself", () => {
    const node = makeEnriched({ childIds: [] })
    const result = filterVisible([node], byId([node]), node.id)
    expect(result.map((n) => n.id)).toContain(node.id)
  })

  it("includes all ancestors of the selected node", () => {
    const grandparent = makeEnriched({ childIds: [] })
    const parent = makeEnriched({ parentId: grandparent.id, childIds: [] })
    const child = makeEnriched({ parentId: parent.id, childIds: [] })
    const grandparentWithChild = { ...grandparent, childIds: [parent.id] }
    const parentWithChild = { ...parent, childIds: [child.id] }
    const all = [grandparentWithChild, parentWithChild, child]
    const result = filterVisible(all, byId(all), child.id)
    const ids = result.map((n) => n.id)
    expect(ids).toContain(grandparent.id)
    expect(ids).toContain(parent.id)
    expect(ids).toContain(child.id)
  })

  it("includes all descendants (BFS) of the selected node", () => {
    const grandchild = makeEnriched({ childIds: [] })
    const child = makeEnriched({ childIds: [grandchild.id] })
    const root = makeEnriched({ childIds: [child.id] })
    const all = [root, child, grandchild]
    const result = filterVisible(all, byId(all), root.id)
    const ids = result.map((n) => n.id)
    expect(ids).toContain(child.id)
    expect(ids).toContain(grandchild.id)
  })

  it("excludes sibling nodes not in the selected subtree", () => {
    const sibling = makeEnriched({ childIds: [] })
    const selected = makeEnriched({ childIds: [] })
    const root = makeEnriched({ childIds: [selected.id, sibling.id] })
    const all = [root, selected, sibling]
    const result = filterVisible(all, byId(all), selected.id)
    expect(result.map((n) => n.id)).not.toContain(sibling.id)
  })
})

// ── buildRFElements ───────────────────────────────────────────────────

describe("buildRFElements", () => {
  const noop = () => {}

  it("produces one rfNode per enriched node", () => {
    const a = makeEnriched()
    const b = makeEnriched()
    const { rfNodes } = buildRFElements([a, b], null, noop)
    expect(rfNodes).toHaveLength(2)
  })

  it("marks the selected node as selected", () => {
    const a = makeEnriched()
    const b = makeEnriched()
    const { rfNodes } = buildRFElements([a, b], a.id, noop)
    const rfA = rfNodes.find((n) => n.id === a.id)!
    const rfB = rfNodes.find((n) => n.id === b.id)!
    expect(rfA.selected).toBe(true)
    expect(rfB.selected).toBe(false)
  })

  it("creates a hierarchy edge for each parent-child pair", () => {
    const child = makeEnriched()
    const parent = makeEnriched({ childIds: [child.id] })
    const { rfEdges } = buildRFElements([parent, child], null, noop)
    const hierarchyEdges = rfEdges.filter((e) => !(e.id as string).startsWith("d-"))
    expect(hierarchyEdges).toHaveLength(1)
    expect(hierarchyEdges[0].source).toBe(parent.id)
    expect(hierarchyEdges[0].target).toBe(child.id)
  })

  it("creates a dependency edge for each dependency relationship", () => {
    const dep = makeEnriched()
    const node = makeEnriched({ dependencyIds: [dep.id] })
    const { rfEdges } = buildRFElements([node, dep], null, noop)
    const depEdges = rfEdges.filter((e) => (e.id as string).startsWith("d-"))
    expect(depEdges).toHaveLength(1)
    expect(depEdges[0].source).toBe(node.id)
    expect(depEdges[0].target).toBe(dep.id)
  })

  it("does not create edges for children outside the visible set", () => {
    const visibleParent = makeEnriched({ childIds: ["hidden-child"] })
    const { rfEdges } = buildRFElements([visibleParent], null, noop)
    expect(rfEdges).toHaveLength(0)
  })

  it("does not create dependency edges for deps outside the visible set", () => {
    const node = makeEnriched({ dependencyIds: ["not-visible"] })
    const { rfEdges } = buildRFElements([node], null, noop)
    expect(rfEdges).toHaveLength(0)
  })

})

// ── applyDagreLayout ──────────────────────────────────────────────────

describe("applyDagreLayout", () => {
  it("assigns a position to every node", () => {
    const nodes = [
      { id: "a", position: { x: 0, y: 0 }, data: {} },
      { id: "b", position: { x: 0, y: 0 }, data: {} },
    ]
    const edges = [{ id: "h-a-b", source: "a", target: "b" }]
    const laid = applyDagreLayout(nodes, edges)
    for (const n of laid) {
      expect(n.position).toBeDefined()
      expect(typeof n.position.x).toBe("number")
      expect(typeof n.position.y).toBe("number")
    }
  })

  it("places parents above their children (y-axis) in TB layout", () => {
    const nodes = [
      { id: "parent", position: { x: 0, y: 0 }, data: {} },
      { id: "child", position: { x: 0, y: 0 }, data: {} },
    ]
    const edges = [{ id: "h-parent-child", source: "parent", target: "child" }]
    const laid = applyDagreLayout(nodes, edges)
    const parentY = laid.find((n) => n.id === "parent")!.position.y
    const childY = laid.find((n) => n.id === "child")!.position.y
    expect(parentY).toBeLessThan(childY)
  })

  it("handles a single isolated node without throwing", () => {
    const nodes = [{ id: "solo", position: { x: 0, y: 0 }, data: {} }]
    expect(() => applyDagreLayout(nodes, [])).not.toThrow()
  })

})

// ── getDescendantIds ──────────────────────────────────────────────────
// Regression for Bug 5: parentOptions was only filtering direct children,
// allowing grandchildren to be picked as a new parent (causing a cycle that
// the server would reject with no user feedback).

describe("getDescendantIds", () => {
  it("returns an empty set for a leaf node", () => {
    const leaf = makeEnriched({ childIds: [] })
    expect(getDescendantIds(leaf.id, [leaf])).toEqual(new Set())
  })

  it("includes direct children", () => {
    const child = makeEnriched({ childIds: [] })
    const parent = makeEnriched({ childIds: [child.id] })
    const ids = getDescendantIds(parent.id, [parent, child])
    expect(ids.has(child.id)).toBe(true)
  })

  it("includes grandchildren (multi-level) — the case that was missing before", () => {
    const grandchild = makeEnriched({ childIds: [] })
    const child = makeEnriched({ childIds: [grandchild.id] })
    const root = makeEnriched({ childIds: [child.id] })
    const ids = getDescendantIds(root.id, [root, child, grandchild])
    expect(ids.has(grandchild.id)).toBe(true)
  })

  it("does not include the node itself", () => {
    const node = makeEnriched({ childIds: [] })
    expect(getDescendantIds(node.id, [node]).has(node.id)).toBe(false)
  })

  it("does not include siblings or unrelated nodes", () => {
    const sibling = makeEnriched({ childIds: [] })
    const child = makeEnriched({ childIds: [] })
    const parent = makeEnriched({ childIds: [child.id] })
    const ids = getDescendantIds(parent.id, [parent, child, sibling])
    expect(ids.has(sibling.id)).toBe(false)
  })

  it("handles a deep chain without visiting any node twice", () => {
    const d = makeEnriched({ childIds: [] })
    const c = makeEnriched({ childIds: [d.id] })
    const b = makeEnriched({ childIds: [c.id] })
    const a = makeEnriched({ childIds: [b.id] })
    const ids = getDescendantIds(a.id, [a, b, c, d])
    expect(ids).toEqual(new Set([b.id, c.id, d.id]))
  })

  it("returns empty set for an unknown nodeId", () => {
    expect(getDescendantIds("ghost", [])).toEqual(new Set())
  })
})
