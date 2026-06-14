import { NextResponse } from "next/server"
import { randomUUID } from "crypto"
import {
  getAllNodes,
  buildNodeStore,
  createNode,
  appendChildId,
  syncDependencyIndexes,
  dbNodeToNode,
  getEntriesForNode,
} from "@/lib/db/queries"
import { enrichNode, detectCycle, injectLifeNode } from "@/lib/graph"
import { createNodeSchema, validate } from "@/lib/validation"
import { computeHabitMetrics } from "@/lib/habit-metrics"

export async function GET() {
  const rows = getAllNodes()

  // Recompute habit scores fresh so they decay correctly without requiring a log entry
  for (const row of rows) {
    if (row.kind === "habit" && row.targetFrequency) {
      const entries = getEntriesForNode(row.id)
      const { healthScore, trajectory } = computeHabitMetrics(row, entries)
      row.healthScore = healthScore
      row.trajectory  = trajectory
    }
  }

  const store = injectLifeNode(buildNodeStore(rows))
  const enriched = Object.values(store.nodes).map((n) => enrichNode(n, store))
  return NextResponse.json(enriched)
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const result = validate(createNodeSchema, body)
  if (!result.success) {
    return NextResponse.json({ error: result.error }, { status: 400 })
  }

  const input = result.data
  const rows = getAllNodes()
  const store = buildNodeStore(rows)

  if (input.parentId && !store.nodes[input.parentId]) {
    return NextResponse.json({ error: "Parent node not found" }, { status: 404 })
  }

  const id = randomUUID()
  const now = new Date().toISOString()

  createNode({
    id,
    name: input.name,
    description: input.description ?? null,
    currentState: (input.currentState as string | number | Record<string, unknown> | null | undefined) ?? null,
    targetState: (input.targetState as string | number | Record<string, unknown> | null | undefined) ?? null,
    healthScore: 50,
    weight: input.weight ?? 1,
    trajectory: input.trajectory ?? "unknown",
    resourceConsumption: input.resourceConsumption ?? null,
    parentId: input.parentId ?? null,
    childIds: [],
    dependencyIds: input.dependencyIds ?? [],
    dependentIds: [],
    tags: input.tags ?? null,
    posX: input.posX ?? 0,
    posY: input.posY ?? 0,
    kind: input.kind ?? "habit",
    unit: input.unit ?? null,
    customUnit: input.customUnit ?? null,
    targetFrequency: input.targetFrequency ?? null,
    frequencyPeriod: input.frequencyPeriod ?? null,
    startValue: input.startValue ?? null,
    targetValue: input.targetValue ?? null,
    status: input.status ?? null,
    completion: input.completion ?? null,
    deadline: input.deadline ?? null,
    createdAt: now,
    updatedAt: now,
  })

  if (input.parentId) appendChildId(input.parentId, id)
  if (input.dependencyIds?.length) {
    syncDependencyIndexes([], input.dependencyIds, id)
  }

  const freshRows = getAllNodes()
  const freshStore = buildNodeStore(freshRows)
  return NextResponse.json(enrichNode(freshStore.nodes[id], freshStore), { status: 201 })
}
