import { eq, desc, and, gte, lte } from "drizzle-orm"
import { db } from "./client"
import { nodes, entries, chats } from "./schema"
import type { DbNode, DbEntry, InsertNode, InsertEntry, DbChat, InsertChat } from "./schema"
import type { Node, NodeStore, NodeState, ResourceConsumption, Trajectory, NodeKind, TaskStatus, HabitUnit, FrequencyPeriod, Chat, ChatMessage } from "@/lib/types"

// ── Node conversion ───────────────────────────────────────────────────

export function dbNodeToNode(row: DbNode): Node {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? undefined,
    healthScore: row.healthScore,
    weight: row.weight,
    trajectory: (row.trajectory as Trajectory) ?? "unknown",
    resourceConsumption: (row.resourceConsumption ?? {}) as ResourceConsumption,
    parentId: row.parentId ?? undefined,
    childIds: row.childIds ?? [],
    dependencyIds: row.dependencyIds ?? [],
    dependentIds: row.dependentIds ?? [],
    tags: row.tags ?? undefined,
    currentState: row.currentState as NodeState | undefined ?? undefined,
    targetState: row.targetState as NodeState | undefined ?? undefined,
    posX: row.posX ?? 0,
    posY: row.posY ?? 0,
    kind: (row.kind as NodeKind) ?? "habit",
    unit: row.unit as HabitUnit | undefined ?? undefined,
    customUnit: row.customUnit ?? undefined,
    targetFrequency: row.targetFrequency ?? undefined,
    frequencyPeriod: row.frequencyPeriod as FrequencyPeriod | undefined ?? undefined,
    startValue: row.startValue ?? undefined,
    targetValue: row.targetValue ?? undefined,
    status: row.status as TaskStatus | undefined ?? undefined,
    completion: row.completion ?? undefined,
    deadline: row.deadline ?? undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function buildNodeStore(dbNodes: DbNode[]): NodeStore {
  return {
    nodes: Object.fromEntries(dbNodes.map((r) => [r.id, dbNodeToNode(r)])),
  }
}

// ── Node queries ──────────────────────────────────────────────────────

export function getAllNodes(): DbNode[] {
  return db.select().from(nodes).all()
}

export function getNodeById(id: string): DbNode | undefined {
  return db.select().from(nodes).where(eq(nodes.id, id)).get()
}

export function createNode(values: InsertNode): DbNode {
  db.insert(nodes).values(values).run()
  return db.select().from(nodes).where(eq(nodes.id, values.id!)).get()!
}

export function updateNode(id: string, values: Partial<InsertNode>): DbNode | undefined {
  db.update(nodes).set(values).where(eq(nodes.id, id)).run()
  return db.select().from(nodes).where(eq(nodes.id, id)).get()
}

export function deleteNode(id: string): void {
  db.delete(nodes).where(eq(nodes.id, id)).run()
}

export function appendChildId(parentId: string, childId: string): void {
  const parent = getNodeById(parentId)
  if (!parent) return
  const updated = [...(parent.childIds ?? []).filter((id) => id !== childId), childId]
  db.update(nodes).set({ childIds: updated }).where(eq(nodes.id, parentId)).run()
}

export function removeChildId(parentId: string, childId: string): void {
  const parent = getNodeById(parentId)
  if (!parent) return
  const updated = (parent.childIds ?? []).filter((id) => id !== childId)
  db.update(nodes).set({ childIds: updated }).where(eq(nodes.id, parentId)).run()
}

export function syncDependencyIndexes(
  oldDepIds: string[],
  newDepIds: string[],
  nodeId: string
): void {
  const removed = oldDepIds.filter((id) => !newDepIds.includes(id))
  const added = newDepIds.filter((id) => !oldDepIds.includes(id))

  for (const depId of removed) {
    const dep = getNodeById(depId)
    if (!dep) continue
    const updated = (dep.dependentIds ?? []).filter((id) => id !== nodeId)
    db.update(nodes).set({ dependentIds: updated }).where(eq(nodes.id, depId)).run()
  }

  for (const depId of added) {
    const dep = getNodeById(depId)
    if (!dep) continue
    const current = dep.dependentIds ?? []
    if (!current.includes(nodeId)) {
      db.update(nodes).set({ dependentIds: [...current, nodeId] }).where(eq(nodes.id, depId)).run()
    }
  }
}

// ── Entry queries ─────────────────────────────────────────────────────

export function getEntriesForNode(nodeId: string): DbEntry[] {
  return db
    .select()
    .from(entries)
    .where(eq(entries.nodeId, nodeId))
    .orderBy(desc(entries.timestamp))
    .all()
}

export function createEntry(values: InsertEntry): DbEntry {
  db.insert(entries).values(values).run()
  return db.select().from(entries).where(eq(entries.id, values.id!)).get()!
}

export function updateEntry(id: string, values: Partial<InsertEntry>): DbEntry | undefined {
  db.update(entries).set(values).where(eq(entries.id, id)).run()
  return db.select().from(entries).where(eq(entries.id, id)).get()
}

export function getEntryForNodeInPeriod(nodeId: string, from: number, to: number): DbEntry | undefined {
  return db
    .select()
    .from(entries)
    .where(and(eq(entries.nodeId, nodeId), gte(entries.timestamp, from), lte(entries.timestamp, to)))
    .orderBy(desc(entries.timestamp))
    .get()
}

export function getEntryById(id: string): DbEntry | undefined {
  return db.select().from(entries).where(eq(entries.id, id)).get()
}

export function deleteEntry(id: string): void {
  db.delete(entries).where(eq(entries.id, id)).run()
}

// ── Chat queries ──────────────────────────────────────────────────────

function dbChatToChat(row: DbChat): Chat {
  return {
    id: row.id,
    title: row.title,
    parentId: row.parentId ?? null,
    parentName: row.parentName ?? null,
    messages: (row.messages as unknown[]) as ChatMessage[],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function getAllChats(): Chat[] {
  return db.select().from(chats).orderBy(desc(chats.updatedAt)).all().map(dbChatToChat)
}

export function createChatRecord(values: InsertChat): Chat {
  db.insert(chats).values(values).run()
  return dbChatToChat(db.select().from(chats).where(eq(chats.id, values.id!)).get()!)
}

export function updateChatRecord(id: string, values: Partial<InsertChat>): Chat | undefined {
  db.update(chats).set(values).where(eq(chats.id, id)).run()
  const row = db.select().from(chats).where(eq(chats.id, id)).get()
  return row ? dbChatToChat(row) : undefined
}
