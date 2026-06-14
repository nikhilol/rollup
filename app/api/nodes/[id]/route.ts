import { NextResponse } from "next/server"
import {
  getAllNodes,
  getNodeById,
  buildNodeStore,
  updateNode,
  deleteNode,
  appendChildId,
  removeChildId,
  syncDependencyIndexes,
} from "@/lib/db/queries"
import { enrichNode, detectCycle } from "@/lib/graph"
import { updateNodeSchema, validate } from "@/lib/validation"
import { LIFE_NODE_ID } from "@/lib/types"

type Params = { params: Promise<{ id: string }> }

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params
  const rows = getAllNodes()
  const store = buildNodeStore(rows)
  const node = store.nodes[id]
  if (!node) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json(enrichNode(node, store))
}

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params
  if (id === LIFE_NODE_ID) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const body = await request.json().catch(() => null)
  const result = validate(updateNodeSchema, body)
  if (!result.success) {
    return NextResponse.json({ error: result.error }, { status: 400 })
  }

  const existing = getNodeById(id)
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const input = result.data
  const rows = getAllNodes()
  const store = buildNodeStore(rows)

  if (input.parentId !== undefined && input.parentId !== existing.parentId) {
    if (input.parentId) {
      if (!store.nodes[input.parentId]) {
        return NextResponse.json({ error: "New parent not found" }, { status: 404 })
      }
      if (detectCycle(input.parentId, id, "childIds", store)) {
        return NextResponse.json({ error: "Would create a cycle" }, { status: 400 })
      }
    }
    if (existing.parentId) removeChildId(existing.parentId, id)
    if (input.parentId) appendChildId(input.parentId, id)
  }

  if (input.dependencyIds !== undefined) {
    syncDependencyIndexes(existing.dependencyIds ?? [], input.dependencyIds, id)
  }

  const now = new Date().toISOString()
  updateNode(id, {
    ...(input.name !== undefined && { name: input.name }),
    ...(input.description !== undefined && { description: input.description ?? null }),
    ...(input.weight !== undefined && { weight: input.weight }),
    ...(input.trajectory !== undefined && { trajectory: input.trajectory }),
    ...(input.resourceConsumption !== undefined && { resourceConsumption: input.resourceConsumption ?? null }),
    ...(input.parentId !== undefined && { parentId: input.parentId ?? null }),
    ...(input.dependencyIds !== undefined && { dependencyIds: input.dependencyIds }),
    ...(input.tags !== undefined && { tags: input.tags ?? null }),
    ...(input.currentState !== undefined && { currentState: (input.currentState as string | number | Record<string, unknown> | null | undefined) ?? null }),
    ...(input.targetState !== undefined && { targetState: (input.targetState as string | number | Record<string, unknown> | null | undefined) ?? null }),
    ...(input.posX !== undefined && { posX: input.posX }),
    ...(input.posY !== undefined && { posY: input.posY }),
    ...(input.kind !== undefined && { kind: input.kind }),
    ...(input.unit !== undefined && { unit: input.unit ?? null }),
    ...(input.customUnit !== undefined && { customUnit: input.customUnit ?? null }),
    ...(input.targetFrequency !== undefined && { targetFrequency: input.targetFrequency ?? null }),
    ...(input.frequencyPeriod !== undefined && { frequencyPeriod: input.frequencyPeriod ?? null }),
    ...(input.startValue !== undefined && { startValue: input.startValue ?? null }),
    ...(input.targetValue !== undefined && { targetValue: input.targetValue ?? null }),
    ...(input.status !== undefined && { status: input.status ?? null }),
    ...(input.completion !== undefined && { completion: input.completion ?? null }),
    ...(input.deadline !== undefined && { deadline: input.deadline ?? null }),
    updatedAt: now,
  })

  const freshRows = getAllNodes()
  const freshStore = buildNodeStore(freshRows)
  return NextResponse.json(enrichNode(freshStore.nodes[id], freshStore))
}

export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params
  if (id === LIFE_NODE_ID) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const existing = getNodeById(id)
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 })

  if (existing.parentId) removeChildId(existing.parentId, id)
  if (existing.dependencyIds?.length) {
    syncDependencyIndexes(existing.dependencyIds, [], id)
  }
  for (const depId of existing.dependentIds ?? []) {
    const dep = getNodeById(depId)
    if (dep) {
      updateNode(depId, {
        dependencyIds: (dep.dependencyIds ?? []).filter((d) => d !== id),
      })
    }
  }
  for (const childId of existing.childIds ?? []) {
    updateNode(childId, { parentId: null })
  }

  deleteNode(id)
  return new NextResponse(null, { status: 204 })
}
