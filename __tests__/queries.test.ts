import { vi, describe, it, expect, beforeEach } from "vitest"
import { randomUUID } from "crypto"

vi.mock("@/lib/db/client", async () => {
  const { default: BetterSqlite3 } = await import("better-sqlite3")
  const { drizzle } = await import("drizzle-orm/better-sqlite3")
  const schema = await import("@/lib/db/schema")

  const sqlite = new BetterSqlite3(":memory:")
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS nodes (
      id                  TEXT PRIMARY KEY,
      name                TEXT NOT NULL,
      description         TEXT,
      health_score        REAL NOT NULL DEFAULT 50,
      weight              REAL NOT NULL DEFAULT 1,
      trajectory          TEXT NOT NULL DEFAULT 'unknown',
      resource_consumption TEXT,
      parent_id           TEXT,
      child_ids           TEXT NOT NULL DEFAULT '[]',
      dependency_ids      TEXT NOT NULL DEFAULT '[]',
      dependent_ids       TEXT NOT NULL DEFAULT '[]',
      tags                TEXT,
      current_state       TEXT,
      target_state        TEXT,
      pos_x               REAL NOT NULL DEFAULT 0,
      pos_y               REAL NOT NULL DEFAULT 0,
      kind                TEXT NOT NULL DEFAULT 'habit',
      unit                TEXT,
      custom_unit         TEXT,
      target_frequency    REAL,
      frequency_period    TEXT,
      start_value         REAL,
      target_value        REAL,
      status              TEXT,
      completion          REAL,
      deadline            TEXT,
      created_at          TEXT NOT NULL,
      updated_at          TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS entries (
      id        TEXT PRIMARY KEY,
      node_id   TEXT NOT NULL,
      value     TEXT NOT NULL,
      note      TEXT,
      timestamp INTEGER NOT NULL
    );
  `)

  return { db: drizzle(sqlite, { schema }) }
})

import {
  getAllNodes,
  getNodeById,
  createNode,
  updateNode,
  deleteNode,
  appendChildId,
  syncDependencyIndexes,
} from "@/lib/db/queries"
import type { InsertNode } from "@/lib/db/schema"

const NOW = new Date().toISOString()

function baseNode(overrides: Partial<InsertNode> = {}): InsertNode {
  return {
    id: randomUUID(),
    name: "Test Node",
    healthScore: 50,
    weight: 1,
    trajectory: "unknown",
    resourceConsumption: null,
    parentId: null,
    childIds: [],
    dependencyIds: [],
    dependentIds: [],
    tags: null,
    currentState: null,
    targetState: null,
    posX: 0,
    posY: 0,
    kind: "area",
    unit: null,
    customUnit: null,
    targetFrequency: null,
    frequencyPeriod: null,
    startValue: null,
    targetValue: null,
    status: null,
    completion: null,
    deadline: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

beforeEach(() => {
  for (const row of getAllNodes()) deleteNode(row.id)
})

// ── CRUD ──────────────────────────────────────────────────────────────

describe("createNode / getAllNodes / getNodeById", () => {
  it("createNode inserts a retrievable row", () => {
    const data = baseNode({ name: "Alpha" })
    createNode(data)
    const found = getNodeById(data.id!)
    expect(found).toBeDefined()
    expect(found!.name).toBe("Alpha")
  })

  it("getAllNodes returns all inserted nodes", () => {
    createNode(baseNode({ name: "A" }))
    createNode(baseNode({ name: "B" }))
    expect(getAllNodes().length).toBeGreaterThanOrEqual(2)
  })

  it("getNodeById returns undefined for a missing id", () => {
    expect(getNodeById("definitely-missing")).toBeUndefined()
  })
})

describe("updateNode", () => {
  it("updates specified fields and leaves others unchanged", () => {
    const data = baseNode({ name: "Original" })
    createNode(data)
    updateNode(data.id!, { name: "Updated", updatedAt: NOW })
    const updated = getNodeById(data.id!)
    expect(updated!.name).toBe("Updated")
    expect(updated!.healthScore).toBe(50)
  })
})

describe("deleteNode", () => {
  it("removes the node from the store", () => {
    const data = baseNode()
    createNode(data)
    deleteNode(data.id!)
    expect(getNodeById(data.id!)).toBeUndefined()
  })

  it("is idempotent — deleting a non-existent node does not throw", () => {
    expect(() => deleteNode("ghost-id")).not.toThrow()
  })
})

// ── Edge cases for child/dependency index helpers ─────────────────────

describe("appendChildId", () => {
  it("does not add a duplicate child id", () => {
    const parent = baseNode({ id: "p2", childIds: ["c2"] })
    createNode(parent)

    appendChildId("p2", "c2")

    const updated = getNodeById("p2")
    const occurrences = (updated!.childIds as string[]).filter((id) => id === "c2")
    expect(occurrences).toHaveLength(1)
  })
})

describe("syncDependencyIndexes", () => {
  it("does not add duplicate dependentId entries", () => {
    const dep = baseNode({ id: "dep3", dependentIds: ["node3"] })
    const node = baseNode({ id: "node3" })
    createNode(dep)
    createNode(node)

    syncDependencyIndexes([], ["dep3"], "node3")

    const count = (getNodeById("dep3")!.dependentIds as string[]).filter((id) => id === "node3").length
    expect(count).toBe(1)
  })

  it("gracefully skips missing dependency nodes", () => {
    expect(() => syncDependencyIndexes([], ["ghost-dep"], "some-node")).not.toThrow()
  })
})
