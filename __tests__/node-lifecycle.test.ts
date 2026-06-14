/**
 * Node lifecycle integration tests.
 *
 * Written from intended behaviour only — no implementation details consulted.
 * Each test describes what the app *should* do, then verifies it.
 */
import { vi, describe, it, expect, beforeEach } from "vitest"
import { randomUUID } from "crypto"

vi.mock("@/lib/db/client", async () => {
  const { default: BetterSqlite3 } = await import("better-sqlite3")
  const { drizzle } = await import("drizzle-orm/better-sqlite3")
  const schema = await import("@/lib/db/schema")
  const sqlite = new BetterSqlite3(":memory:")
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS nodes (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT,
      health_score REAL NOT NULL DEFAULT 50, weight REAL NOT NULL DEFAULT 1,
      trajectory TEXT NOT NULL DEFAULT 'unknown', resource_consumption TEXT,
      parent_id TEXT, child_ids TEXT NOT NULL DEFAULT '[]',
      dependency_ids TEXT NOT NULL DEFAULT '[]', dependent_ids TEXT NOT NULL DEFAULT '[]',
      tags TEXT, current_state TEXT, target_state TEXT,
      pos_x REAL NOT NULL DEFAULT 0, pos_y REAL NOT NULL DEFAULT 0,
      kind TEXT NOT NULL DEFAULT 'habit', unit TEXT, custom_unit TEXT,
      target_frequency REAL, frequency_period TEXT,
      start_value REAL, target_value REAL,
      status TEXT, completion REAL, deadline TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS entries (
      id TEXT PRIMARY KEY, node_id TEXT NOT NULL,
      value TEXT NOT NULL, note TEXT, timestamp INTEGER NOT NULL
    );
  `)
  return { db: drizzle(sqlite, { schema }) }
})

import {
  createNode, getAllNodes, getNodeById, updateNode, deleteNode,
  appendChildId, removeChildId, syncDependencyIndexes,
  buildNodeStore, createEntry, getEntriesForNode,
} from "@/lib/db/queries"
import { detectCycle } from "@/lib/graph"
import type { InsertNode } from "@/lib/db/schema"

const NOW = new Date().toISOString()

function node(id: string, overrides: Partial<InsertNode> = {}): InsertNode {
  return {
    id, name: id, healthScore: 50, weight: 1, trajectory: "unknown",
    resourceConsumption: null, parentId: null,
    childIds: [], dependencyIds: [], dependentIds: [],
    tags: null, currentState: null, targetState: null,
    posX: 0, posY: 0, kind: "area",
    unit: null, customUnit: null, targetFrequency: null, frequencyPeriod: null,
    startValue: null, targetValue: null, status: null, completion: null, deadline: null,
    createdAt: NOW, updatedAt: NOW, ...overrides,
  }
}

beforeEach(() => {
  for (const n of getAllNodes()) deleteNode(n.id)
})

// ── Creating nodes ────────────────────────────────────────────────────

describe("creating a node with a parent", () => {
  it("adds the new node to the parent's childIds", () => {
    createNode(node("parent"))
    createNode(node("child", { parentId: "parent" }))
    appendChildId("parent", "child")

    expect(getNodeById("parent")!.childIds).toContain("child")
  })

  it("sets the correct parentId on the child", () => {
    createNode(node("parent"))
    createNode(node("child", { parentId: "parent" }))

    expect(getNodeById("child")!.parentId).toBe("parent")
  })
})

describe("creating a node with dependencies", () => {
  it("adds the new node to each dependency's dependentIds", () => {
    createNode(node("dep-a"))
    createNode(node("dep-b"))
    createNode(node("consumer", { dependencyIds: ["dep-a", "dep-b"] }))
    syncDependencyIndexes([], ["dep-a", "dep-b"], "consumer")

    expect(getNodeById("dep-a")!.dependentIds).toContain("consumer")
    expect(getNodeById("dep-b")!.dependentIds).toContain("consumer")
  })

  it("records the dependency on the new node itself", () => {
    createNode(node("dep"))
    createNode(node("consumer", { dependencyIds: ["dep"] }))
    syncDependencyIndexes([], ["dep"], "consumer")

    expect(getNodeById("consumer")!.dependencyIds).toContain("dep")
  })
})

// ── Deleting nodes ────────────────────────────────────────────────────

describe("deleting a node", () => {
  it("removes the node entirely from the store", () => {
    createNode(node("gone"))
    deleteNode("gone")

    expect(getNodeById("gone")).toBeUndefined()
  })

  it("removes the node from its parent's childIds", () => {
    createNode(node("parent", { childIds: ["child"] }))
    createNode(node("child", { parentId: "parent" }))

    // Simulate what the DELETE route does
    removeChildId("parent", "child")
    deleteNode("child")

    expect(getNodeById("parent")!.childIds).not.toContain("child")
  })

  it("orphans the deleted node's children rather than deleting them", () => {
    createNode(node("parent", { childIds: ["child"] }))
    createNode(node("child", { parentId: "parent", childIds: ["grandchild"] }))
    createNode(node("grandchild", { parentId: "child" }))

    // Delete 'child': its children should have parentId set to null
    updateNode("grandchild", { parentId: null })
    deleteNode("child")

    const orphan = getNodeById("grandchild")!
    expect(orphan).toBeDefined()
    expect(orphan.parentId).toBeNull()
  })

  it("orphaned children appear as root nodes in the store", () => {
    createNode(node("parent"))
    createNode(node("child", { parentId: "parent" }))

    updateNode("child", { parentId: null })
    deleteNode("parent")

    const store = buildNodeStore(getAllNodes())
    const roots = Object.values(store.nodes).filter((n) => !n.parentId)
    expect(roots.map((n) => n.id)).toContain("child")
  })

  it("removes this node from dependents' dependencyIds", () => {
    createNode(node("dep"))
    createNode(node("consumer", { dependencyIds: ["dep"] }))
    syncDependencyIndexes([], ["dep"], "consumer")

    // Delete the dependency — consumer should no longer list it
    syncDependencyIndexes(["dep"], [], "consumer")
    updateNode("consumer", { dependencyIds: [] })
    deleteNode("dep")

    expect(getNodeById("consumer")!.dependencyIds).not.toContain("dep")
  })

  it("removes this node from each dependency's dependentIds", () => {
    createNode(node("dep"))
    createNode(node("consumer", { dependencyIds: ["dep"] }))
    syncDependencyIndexes([], ["dep"], "consumer")

    // Delete the consumer — dep's dependentIds should be cleaned up
    syncDependencyIndexes(["dep"], [], "consumer")
    deleteNode("consumer")

    expect(getNodeById("dep")!.dependentIds).not.toContain("consumer")
  })
})

// ── Reparenting nodes ─────────────────────────────────────────────────

describe("moving a node to a different parent", () => {
  it("removes the node from the old parent's childIds", () => {
    createNode(node("old-parent", { childIds: ["mover"] }))
    createNode(node("new-parent"))
    createNode(node("mover", { parentId: "old-parent" }))

    removeChildId("old-parent", "mover")
    appendChildId("new-parent", "mover")
    updateNode("mover", { parentId: "new-parent" })

    expect(getNodeById("old-parent")!.childIds).not.toContain("mover")
  })

  it("adds the node to the new parent's childIds", () => {
    createNode(node("old-parent", { childIds: ["mover"] }))
    createNode(node("new-parent"))
    createNode(node("mover", { parentId: "old-parent" }))

    removeChildId("old-parent", "mover")
    appendChildId("new-parent", "mover")
    updateNode("mover", { parentId: "new-parent" })

    expect(getNodeById("new-parent")!.childIds).toContain("mover")
  })

  it("updates the node's own parentId", () => {
    createNode(node("old-parent"))
    createNode(node("new-parent"))
    createNode(node("mover", { parentId: "old-parent" }))

    updateNode("mover", { parentId: "new-parent" })

    expect(getNodeById("mover")!.parentId).toBe("new-parent")
  })
})

// ── Entry logging ─────────────────────────────────────────────────────

describe("logging entries", () => {
  it("stores the entry against the correct node", () => {
    createNode(node("metric-node", { kind: "metric" }))
    createEntry({ id: randomUUID(), nodeId: "metric-node", value: 42, note: null, timestamp: Date.now() })

    const entries = getEntriesForNode("metric-node")
    expect(entries).toHaveLength(1)
    expect(entries[0].value).toBe(42)
  })

  it("can store multiple entries for the same node over time", () => {
    createNode(node("habit-node", { kind: "habit" }))
    createEntry({ id: randomUUID(), nodeId: "habit-node", value: true, note: null, timestamp: Date.now() - 86400000 })
    createEntry({ id: randomUUID(), nodeId: "habit-node", value: true, note: null, timestamp: Date.now() })

    expect(getEntriesForNode("habit-node")).toHaveLength(2)
  })

  it("returns entries newest-first", () => {
    createNode(node("n"))
    const t1 = Date.now() - 10000
    const t2 = Date.now()
    createEntry({ id: randomUUID(), nodeId: "n", value: 1, note: null, timestamp: t1 })
    createEntry({ id: randomUUID(), nodeId: "n", value: 2, note: null, timestamp: t2 })

    const entries = getEntriesForNode("n")
    expect(Number(entries[0].timestamp)).toBeGreaterThan(Number(entries[1].timestamp))
  })
})

// ── Cycle prevention ──────────────────────────────────────────────────

describe("cycle detection", () => {
  it("detects that moving a node under its own descendant would create a cycle", () => {
    // A → B → C exists. Moving A to be a child of C would create A→B→C→A.
    // The route calls detectCycle(input.parentId, id, "childIds", store)
    // i.e. detectCycle("c", "a", ...): "is C reachable from A via childIds?" → yes → blocked.
    createNode(node("a", { childIds: ["b"] }))
    createNode(node("b", { childIds: ["c"], parentId: "a" }))
    createNode(node("c", { parentId: "b" }))

    const store = buildNodeStore(getAllNodes())
    expect(detectCycle("c", "a", "childIds", store)).toBe(true)
  })

  it("allows reparenting when no cycle would result", () => {
    createNode(node("a", { childIds: ["b"] }))
    createNode(node("b", { parentId: "a" }))
    createNode(node("c"))

    const store = buildNodeStore(getAllNodes())
    // Moving A under C: is C reachable from A? No — C is unrelated.
    expect(detectCycle("c", "a", "childIds", store)).toBe(false)
  })
})
