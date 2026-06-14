import { NextResponse } from "next/server"
import { randomUUID } from "crypto"
import { createEntry, updateEntry, getEntryForNodeInPeriod, getNodeById, getEntriesForNode, updateNode, getEntryById, deleteEntry } from "@/lib/db/queries"
import { createEntrySchema, validate } from "@/lib/validation"
import type { DbNode, DbEntry } from "@/lib/db/schema"
import { computeHabitMetrics } from "@/lib/habit-metrics"

// ── Metric: trajectory from entry trend ──────────────────────────────

function computeMetricTrajectory(node: DbNode, entries: DbEntry[]): string {
  const sorted = [...entries].sort((a, b) => (a.timestamp as number) - (b.timestamp as number))
  if (sorted.length < 2) return node.trajectory

  const toNum = (e: DbEntry) => Number(e.value)
  const recent = sorted.slice(-3).map(toNum).filter(v => !isNaN(v))
  const older  = sorted.slice(-6, -3).map(toNum).filter(v => !isNaN(v))

  if (recent.length === 0) return node.trajectory

  const recentAvg  = recent.reduce((a, b) => a + b, 0) / recent.length
  const baselineArr = older.length > 0 ? older : [toNum(sorted[sorted.length - 2])]
  const baseline   = baselineArr.reduce((a, b) => a + b, 0) / baselineArr.length

  if (isNaN(baseline)) return node.trajectory

  const diff      = recentAvg - baseline
  const threshold = Math.abs(baseline) * 0.03

  if (Math.abs(diff) <= threshold) return "stagnating"

  if (node.targetValue != null) {
    const range = (node.targetValue as number) - ((node.startValue as number) ?? 0)
    return (range > 0 ? diff > 0 : diff < 0) ? "improving" : "declining"
  }

  return diff > 0 ? "improving" : "declining"
}

// ── Upsert policy ─────────────────────────────────────────────────────

function todayBounds(): { from: number; to: number } {
  const d = new Date()
  const from = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const to = from + 86400000 - 1
  return { from, to }
}

function shouldUpsertToday(node: { kind: string; unit?: string | null }): boolean {
  if (node.kind === "metric") return true
  if (node.kind === "habit" && (node.unit === "boolean" || node.unit === "%")) return true
  return false
}

// ── Route ─────────────────────────────────────────────────────────────

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const result = validate(createEntrySchema, body)
  if (!result.success) {
    return NextResponse.json({ error: result.error }, { status: 400 })
  }

  const node = getNodeById(result.data.nodeId)

  let entry
  let statusCode = 201

  if (node && shouldUpsertToday(node)) {
    const { from, to } = todayBounds()
    const existing = getEntryForNodeInPeriod(result.data.nodeId, from, to)
    if (existing) {
      entry = updateEntry(existing.id, {
        value: result.data.value,
        note: result.data.note ?? null,
      })!
      statusCode = 200
    }
  }

  if (!entry) {
    entry = createEntry({
      id: randomUUID(),
      nodeId: result.data.nodeId,
      value: result.data.value,
      note: result.data.note ?? null,
      timestamp: Date.now(),
    })
  }

  if (!node) return NextResponse.json(entry, { status: statusCode })

  const now = new Date().toISOString()

  if (node.kind === "habit") {
    const allEntries = getEntriesForNode(result.data.nodeId)
    const { healthScore, trajectory } = computeHabitMetrics(node, allEntries)
    updateNode(result.data.nodeId, { healthScore, trajectory, updatedAt: now })
  } else if (node.kind === "metric" && typeof result.data.value !== "boolean") {
    const allEntries = getEntriesForNode(result.data.nodeId)
    const trajectory = computeMetricTrajectory(node, allEntries)
    updateNode(result.data.nodeId, {
      currentState: result.data.value as number | string,
      trajectory,
      updatedAt: now,
    })
  }

  return NextResponse.json(entry, { status: statusCode })
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url)
  const id = searchParams.get("id")
  if (!id) return NextResponse.json({ error: "missing id" }, { status: 400 })

  const entry = getEntryById(id)
  if (!entry) return NextResponse.json({ error: "not found" }, { status: 404 })

  deleteEntry(id)

  const node = getNodeById(entry.nodeId)
  if (node?.kind === "habit") {
    const remaining = getEntriesForNode(entry.nodeId)
    const { healthScore, trajectory } = computeHabitMetrics(node, remaining)
    updateNode(entry.nodeId, { healthScore, trajectory, updatedAt: new Date().toISOString() })
  }

  return new NextResponse(null, { status: 204 })
}
