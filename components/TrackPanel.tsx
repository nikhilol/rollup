"use client"

import { useState, useEffect } from "react"
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  ReferenceLine,
} from "recharts"
import { CheckCircle2, XCircle, Send, Flame } from "lucide-react"
import { healthColor } from "@/lib/ui"
import type { EnrichedNode, Entry, TaskStatus, FrequencyPeriod } from "@/lib/types"

interface TrackPanelProps {
  node: EnrichedNode
  onRefresh?: () => void
}

// ── TrackPanel dispatcher ─────────────────────────────────────────────

export function TrackPanel({ node, onRefresh }: TrackPanelProps) {
  if (node.kind === "task") {
    return <TaskProgressPanel node={node} onRefresh={onRefresh} />
  }
  return <EntryTrackPanel node={node} onRefresh={onRefresh} />
}

// ── Task progress panel ───────────────────────────────────────────────

function TaskProgressPanel({ node, onRefresh }: { node: EnrichedNode; onRefresh?: () => void }) {
  const [status, setStatus] = useState<TaskStatus>(node.status ?? "not_started")
  const [completion, setCompletion] = useState(node.completion ?? 0)
  const [saving, setSaving] = useState(false)

  // Sync if node changes externally
  useEffect(() => {
    setStatus(node.status ?? "not_started")
    setCompletion(node.completion ?? 0)
  }, [node.id, node.status, node.completion])

  async function save() {
    setSaving(true)
    try {
      await fetch(`/api/nodes/${node.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          completion: status === "in_progress" ? completion : undefined,
        }),
      })
      onRefresh?.()
    } finally {
      setSaving(false)
    }
  }

  const statusColor: Record<TaskStatus, string> = {
    not_started: "var(--color-subtle)",
    in_progress: "var(--color-accent)",
    complete:    "var(--color-go)",
    cancelled:   "var(--color-stop)",
  }

  const statusLabel: Record<TaskStatus, string> = {
    not_started: "Not started",
    in_progress: "In progress",
    complete:    "Complete",
    cancelled:   "Cancelled",
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div>
        <Label>Status</Label>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
          {(["not_started", "in_progress", "complete", "cancelled"] as TaskStatus[]).map((s) => (
            <button
              key={s}
              onClick={() => setStatus(s)}
              style={{
                ...trackBtnStyle,
                background: status === s ? `${statusColor[s]}22` : "var(--color-card)",
                border: `1px solid ${status === s ? statusColor[s] : "var(--color-line)"}`,
                color: status === s ? statusColor[s] : "var(--color-muted)",
              }}
            >
              {statusLabel[s]}
            </button>
          ))}
        </div>
      </div>

      {status === "in_progress" && (
        <div>
          <Label>Completion — {completion}%</Label>
          <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center" }}>
            <input
              type="range"
              min={0}
              max={100}
              value={completion}
              onChange={(e) => setCompletion(Number(e.target.value))}
              style={{ flex: 1, accentColor: "var(--color-accent)" }}
            />
            <span style={{ fontSize: 12, fontFamily: "var(--font-mono)", color: "var(--color-muted)", minWidth: 36 }}>
              {completion}%
            </span>
          </div>
          <div style={{ marginTop: 8, height: 4, background: "var(--color-card)", overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${completion}%`, background: "var(--color-accent)", transition: "width 0.2s" }} />
          </div>
        </div>
      )}

      {node.deadline && (
        <div>
          <Label>Deadline</Label>
          <p style={{ marginTop: 4, fontSize: 12, color: "var(--color-muted)", fontFamily: "var(--font-mono)" }}>
            {new Date(node.deadline).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
      )}

      <button
        onClick={save}
        disabled={saving}
        style={{
          ...trackBtnStyle,
          background: "var(--color-card)",
          border: "1px solid var(--color-go)",
          color: "var(--color-go)",
          opacity: saving ? 0.6 : 1,
          alignSelf: "flex-start",
          padding: "7px 16px",
        }}
      >
        {saving ? "Saving…" : "Save progress"}
      </button>
    </div>
  )
}

// ── Frequency progress helpers ────────────────────────────────────────

function getPeriodStart(period: string): number {
  const d = new Date()
  if (period === "day")  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  if (period === "week") return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay()).getTime()
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime()
}

function frequencyProgress(entries: Entry[], node: EnrichedNode): { count: number; target: number; label: string } | null {
  if (!node.targetFrequency || !node.frequencyPeriod) return null
  const start = getPeriodStart(node.frequencyPeriod)
  const slice = entries.filter(e => e.timestamp >= start)
  const count = node.unit === "boolean"
    ? slice.filter(e => e.value === true).length
    : Math.round(slice.reduce((sum, e) => sum + Number(e.value), 0))
  const label = node.frequencyPeriod === "day" ? "today" : node.frequencyPeriod === "week" ? "this week" : "this month"
  return { count, target: node.targetFrequency, label }
}

// ── Entry-based track panel (habit + metric) ──────────────────────────

function EntryTrackPanel({ node, onRefresh }: { node: EnrichedNode; onRefresh?: () => void }) {
  const [entries, setEntries] = useState<Entry[]>([])
  const [loading, setLoading] = useState(true)

  async function fetchEntries() {
    try {
      const res = await fetch(`/api/entries/${node.id}`)
      const data: Entry[] = await res.json()
      setEntries(data)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchEntries()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id])

  async function logEntry(value: string | number | boolean) {
    await fetch("/api/entries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodeId: node.id, value }),
    })
    await fetchEntries()
    onRefresh?.()
  }

  const todayEntry = entries.find((e) => {
    const d = new Date(e.timestamp)
    const today = new Date()
    return (
      d.getDate() === today.getDate() &&
      d.getMonth() === today.getMonth() &&
      d.getFullYear() === today.getFullYear()
    )
  })

  const streak = node.kind === "habit" && node.unit === "boolean" && node.frequencyPeriod === "day"
    ? computeStreak(entries)
    : null

  const freqProgress = node.kind === "habit" ? frequencyProgress(entries, node) : null

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      {/* Frequency progress */}
      {freqProgress && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: "var(--color-fg)" }}>
              {freqProgress.count} / {freqProgress.target}
              <span style={{ fontSize: 11, fontWeight: 400, color: "var(--color-muted)", marginLeft: 6 }}>
                {freqProgress.label}
              </span>
            </span>
            <span style={{ fontSize: 12, fontFamily: "var(--font-mono)", color: freqProgress.count >= freqProgress.target ? "var(--color-go)" : "var(--color-muted)" }}>
              {Math.min(Math.round((freqProgress.count / freqProgress.target) * 100), 100)}%
            </span>
          </div>
          <div style={{ height: 4, background: "var(--color-card)", overflow: "hidden" }}>
            <div style={{
              height: "100%",
              width: `${Math.min((freqProgress.count / freqProgress.target) * 100, 100)}%`,
              background: freqProgress.count >= freqProgress.target ? "var(--color-go)" : "var(--color-accent)",
              transition: "width 0.3s",
            }} />
          </div>
        </div>
      )}

      {/* Streak (daily boolean habits only) */}
      {streak !== null && streak > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Flame size={16} style={{ color: "var(--color-warn)" }} />
          <span style={{ fontSize: 14, fontWeight: 700, color: "var(--color-fg)" }}>
            {streak} day streak
          </span>
        </div>
      )}

      <TrackInput node={node} todayEntry={todayEntry} entries={entries} onLog={logEntry} />

      <div style={{ height: 1, background: "var(--color-line)" }} />

      {entries.length > 0 ? (
        <HistoryChart node={node} entries={entries} />
      ) : (
        !loading && (
          <p style={{ color: "var(--color-muted)", fontSize: 12, textAlign: "center" }}>
            No entries yet — log your first value above.
          </p>
        )
      )}

      {entries.length > 0 && (
        <RecentEntries node={node} entries={entries.slice(0, 10)} onDelete={async (id) => {
          await fetch(`/api/entries?id=${id}`, { method: "DELETE" })
          await fetchEntries()
          onRefresh?.()
        }} />
      )}
    </div>
  )
}

// ── Streak computation ────────────────────────────────────────────────

function computeStreak(entries: Entry[]): number {
  const sorted = [...entries].sort((a, b) => b.timestamp - a.timestamp)
  let streak = 0
  const today = new Date()
  let checkDate = new Date(today.getFullYear(), today.getMonth(), today.getDate())

  for (const entry of sorted) {
    const d = new Date(entry.timestamp)
    const entryDay = new Date(d.getFullYear(), d.getMonth(), d.getDate())
    const diffDays = Math.round((checkDate.getTime() - entryDay.getTime()) / 86400000)

    if (diffDays > 1) break
    if (diffDays === 0 || diffDays === 1) {
      if (entry.value === true) {
        streak++
        checkDate = entryDay
      } else {
        break
      }
    }
  }
  return streak
}

// ── Unit label helper ─────────────────────────────────────────────────

function unitLabel(node: EnrichedNode): string {
  if (node.unit === "custom") return node.customUnit ?? ""
  return node.unit ?? ""
}

// ── Input UI ──────────────────────────────────────────────────────────

function TrackInput({
  node,
  todayEntry,
  entries,
  onLog,
}: {
  node: EnrichedNode
  todayEntry: Entry | undefined
  entries: Entry[]
  onLog: (value: string | number | boolean) => void
}) {
  const [numValue, setNumValue] = useState("")
  const [pctValue, setPctValue] = useState(50)

  // Boolean habit
  if (node.kind === "habit" && node.unit === "boolean") {
    const done    = todayEntry?.value === true
    const notDone = !done  // treat absence of entry as not done
    return (
      <div>
        <Label>Today</Label>
        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <button
            onClick={() => onLog(true)}
            style={{
              ...trackBtnStyle,
              background: "var(--color-card)",
              border: `1px solid ${done ? "var(--color-go)" : "var(--color-line)"}`,
              color: done ? "var(--color-go)" : "var(--color-fg)",
              flex: 1,
            }}
          >
            <CheckCircle2 size={14} />
            Done
          </button>
          <button
            onClick={() => onLog(false)}
            style={{
              ...trackBtnStyle,
              background: "var(--color-card)",
              border: `1px solid ${notDone ? "var(--color-stop)" : "var(--color-line)"}`,
              color: notDone ? "var(--color-stop)" : "var(--color-fg)",
              flex: 1,
            }}
          >
            <XCircle size={14} />
            Not done
          </button>
        </div>
      </div>
    )
  }

  // Percentage habit
  if (node.kind === "habit" && node.unit === "%") {
    return (
      <div>
        <Label>Log a value — {pctValue}%</Label>
        <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center" }}>
          <input
            type="range"
            min={0}
            max={100}
            value={pctValue}
            onChange={(e) => setPctValue(Number(e.target.value))}
            style={{ flex: 1, accentColor: "var(--color-accent)" }}
          />
          <button
            onClick={() => onLog(pctValue)}
            style={{ ...trackBtnStyle, background: "var(--color-card)", border: "1px solid var(--color-accent)", color: "var(--color-accent)" }}
          >
            <Send size={13} />
            Log
          </button>
        </div>
        {todayEntry && (
          <p style={{ marginTop: 6, fontSize: 11, color: "var(--color-muted)" }}>
            Today: {String(todayEntry.value)}%
          </p>
        )}
      </div>
    )
  }

  // Counting habit (numeric, has frequency target — e.g. "10 chess games per week")
  if (node.kind === "habit" && node.targetFrequency && node.frequencyPeriod && node.unit !== "boolean" && node.unit !== "%") {
    const label = unitLabel(node)
    const unitSuffix = label ? ` ${label}` : ""
    const periodStart = getPeriodStart(node.frequencyPeriod)
    const periodSlice = entries.filter(e => e.timestamp >= periodStart)
    const periodTotal = Math.round(periodSlice.reduce((sum, e) => sum + Number(e.value), 0))
    const pLabel = node.frequencyPeriod === "day" ? "today" : node.frequencyPeriod === "week" ? "this week" : "this month"

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <Label>Log{unitSuffix}</Label>
        <button
          onClick={() => onLog(1)}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            padding: "16px",
            background: "var(--color-card)",
            border: "1px solid var(--color-accent)",
            color: "var(--color-accent)",
            fontSize: 17,
            fontWeight: 700,
            cursor: "pointer",
            fontFamily: "var(--font-sans)",
            transition: "background 0.1s",
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = "color-mix(in srgb, var(--color-accent) 10%, var(--color-card))" }}
          onMouseLeave={(e) => { e.currentTarget.style.background = "var(--color-card)" }}
        >
          +1{unitSuffix}
        </button>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            type="number"
            value={numValue}
            onChange={(e) => setNumValue(e.target.value)}
            placeholder={`log multiple${unitSuffix}`}
            style={inputStyle}
            min={1}
          />
          <button
            onClick={() => {
              if (numValue.trim()) {
                onLog(Number(numValue))
                setNumValue("")
              }
            }}
            style={{ ...trackBtnStyle, background: "var(--color-card)", border: "1px solid var(--color-accent)", color: "var(--color-accent)" }}
          >
            <Send size={13} />
            Log
          </button>
        </div>
        {periodTotal > 0 && (
          <p style={{ fontSize: 11, color: "var(--color-muted)", margin: 0 }}>
            {periodTotal}{unitSuffix} {pLabel}
          </p>
        )}
      </div>
    )
  }

  // Numeric (habit with any other unit, or metric)
  const label = unitLabel(node)
  return (
    <div>
      <Label>Log a value{label ? ` (${label})` : ""}</Label>
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <input
          type="number"
          value={numValue}
          onChange={(e) => setNumValue(e.target.value)}
          placeholder={label || "value"}
          style={inputStyle}
        />
        {label && (
          <span style={{ display: "flex", alignItems: "center", fontSize: 12, color: "var(--color-muted)", flexShrink: 0 }}>
            {label}
          </span>
        )}
        <button
          onClick={() => {
            if (numValue.trim()) {
              onLog(Number(numValue))
              setNumValue("")
            }
          }}
          style={{ ...trackBtnStyle, background: "var(--color-card)", border: "1px solid var(--color-accent)", color: "var(--color-accent)" }}
        >
          <Send size={13} />
          Log
        </button>
      </div>
      {todayEntry && (
        <p style={{ marginTop: 6, fontSize: 11, color: "var(--color-muted)" }}>
          Latest: {String(todayEntry.value)}{label ? ` ${label}` : ""}
        </p>
      )}
    </div>
  )
}

// ── Chart ──────────────────────────────────────────────────────────────

function HistoryChart({ node, entries }: { node: EnrichedNode; entries: Entry[] }) {
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000
  const recent = entries.filter((e) => e.timestamp >= cutoff).reverse()

  // Counting habit — group by period, show target reference line
  if (node.kind === "habit" && node.targetFrequency && node.frequencyPeriod && node.unit !== "boolean" && node.unit !== "%") {
    const data = groupEntriesByPeriod(entries, node.frequencyPeriod)
    const target = node.targetFrequency
    const label = unitLabel(node)
    const periodName = node.frequencyPeriod === "day" ? "daily" : node.frequencyPeriod === "week" ? "weekly" : "monthly"
    const maxVal = Math.max(...data.map(d => d.total), target)
    const yMax = Math.ceil(maxVal * 1.2)
    return (
      <ChartWrap title={`${periodName} total${label ? ` · ${label}` : ""}`}>
        <ResponsiveContainer width="100%" height={130}>
          <BarChart data={data} barSize={18}>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
            <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} />
            <YAxis tick={axisTick} axisLine={false} tickLine={false} width={24} domain={[0, yMax]} />
            <Tooltip
              contentStyle={{
                background: "var(--color-card)",
                border: "1px solid var(--color-line)",
                fontSize: 12,
                fontFamily: "var(--font-mono)",
              }}
              formatter={(v) => [`${v}${label ? ` ${label}` : ""}`, "total"]}
            />
            <ReferenceLine y={target} stroke="var(--color-go)" strokeDasharray="4 3" strokeWidth={1} />
            <Bar dataKey="total" radius={[2, 2, 0, 0]}>
              {data.map((d, i) => (
                <Cell key={i} fill={barColor(d.total, target)} fillOpacity={0.9} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartWrap>
    )
  }

  if (node.kind === "habit" && node.unit === "boolean") {
    const data = recent.map((e) => ({
      date: fmtDate(e.timestamp),
      value: e.value === true ? 1 : 0,
    }))
    return (
      <ChartWrap title="Last 30 days">
        <ResponsiveContainer width="100%" height={100}>
          <BarChart data={data} barSize={8} barCategoryGap={2}>
            <XAxis dataKey="date" tick={axisTick} axisLine={false} tickLine={false} />
            <Bar dataKey="value">
              {data.map((entry, i) => (
                <Cell key={i} fill={entry.value ? "var(--color-go)" : "var(--color-stop)"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartWrap>
    )
  }

  // Numeric (habit % or custom, or metric)
  const data = recent.map((e) => ({
    ts: e.timestamp,
    value: Number(e.value),
  }))
  const color = healthColor(node.computedHealthScore)
  const label = unitLabel(node)
  return (
    <ChartWrap title={`Last 30 days${label ? ` · ${label}` : ""}`}>
      <ResponsiveContainer width="100%" height={120}>
        <LineChart data={data}>
          <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
          <XAxis
            dataKey="ts"
            type="number"
            scale="time"
            domain={["dataMin", "dataMax"]}
            tickFormatter={(ts: number) => fmtDate(ts)}
            tick={axisTick}
            axisLine={false}
            tickLine={false}
          />
          <YAxis tick={axisTick} axisLine={false} tickLine={false} width={32} />
          <Tooltip
            contentStyle={{
              background: "var(--color-card)",
              border: "1px solid var(--color-line)",
              fontSize: 12,
              fontFamily: "var(--font-mono)",
            }}
            labelFormatter={(ts) => fmtDate(Number(ts))}
          />
          <Line
            type="monotone"
            dataKey="value"
            stroke={color}
            strokeWidth={1.5}
            dot={{ fill: color, r: 2 }}
            activeDot={{ r: 4 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartWrap>
  )
}

function barColor(value: number, target: number): string {
  const pct = target > 0 ? value / target : 1
  if (pct >= 1)    return "var(--color-go)"
  if (pct >= 0.66) return "var(--color-warn)"
  return "var(--color-stop)"
}

// ── Period grouping helpers ────────────────────────────────────────────

function periodKey(ts: number, period: FrequencyPeriod): string {
  const d = new Date(ts)
  if (period === "day") {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  }
  if (period === "week") {
    const ws = new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay())
    return `${ws.getFullYear()}-${String(ws.getMonth() + 1).padStart(2, "0")}-${String(ws.getDate()).padStart(2, "0")}`
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}

function periodKeyToLabel(key: string, period: FrequencyPeriod): string {
  if (period === "month") {
    const [y, m] = key.split("-")
    return new Date(Number(y), Number(m) - 1).toLocaleDateString("en-GB", { month: "short", year: "2-digit" })
  }
  const d = new Date(key + (period === "week" ? "T00:00:00" : "T00:00:00"))
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
}

function groupEntriesByPeriod(entries: Entry[], period: FrequencyPeriod): { label: string; total: number }[] {
  const buckets = new Map<string, number>()
  for (const e of entries) {
    const key = periodKey(e.timestamp, period)
    buckets.set(key, (buckets.get(key) ?? 0) + Number(e.value))
  }
  const sorted = [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-12)
  return sorted.map(([key, total]) => ({ label: periodKeyToLabel(key, period), total: Math.round(total) }))
}

function RecentEntries({ node, entries, onDelete }: { node: EnrichedNode; entries: Entry[]; onDelete: (id: string) => void }) {
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const isBooleanHabit = node.kind === "habit" && node.unit === "boolean"
  const label = unitLabel(node)

  async function handleDelete(id: string) {
    setDeletingId(id)
    await onDelete(id)
    setDeletingId(null)
  }

  return (
    <div>
      <Label>Recent entries</Label>
      <div style={{ marginTop: 8, border: "1px solid var(--color-line)" }}>
        {entries.map((e, i) => (
          <div
            key={e.id}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: 11.5,
              padding: "5px 10px",
              borderBottom: i < entries.length - 1 ? "1px solid var(--color-line)" : "none",
              background: i % 2 === 0 ? "var(--color-card)" : "transparent",
              opacity: deletingId === e.id ? 0.4 : 1,
              transition: "opacity 0.15s",
            }}
          >
            <span style={{ color: "var(--color-muted)" }}>
              {new Date(e.timestamp).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
            </span>
            <span style={{ color: "var(--color-fg)", fontFamily: "var(--font-mono)", flex: 1, textAlign: "right", marginRight: 10 }}>
              {isBooleanHabit
                ? e.value === true ? "✓ Done" : "✗ Not done"
                : `${String(e.value)}${label ? ` ${label}` : ""}`}
            </span>
            <button
              onClick={() => handleDelete(e.id)}
              disabled={deletingId !== null}
              style={{
                background: "none",
                border: "none",
                color: "var(--color-subtle)",
                cursor: "pointer",
                padding: "2px 4px",
                fontSize: 13,
                lineHeight: 1,
                fontFamily: "var(--font-sans)",
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = "var(--color-stop)" }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = "var(--color-subtle)" }}
              title="Delete entry"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Utils ──────────────────────────────────────────────────────────────

function Label({ children }: { children: React.ReactNode }) {
  return (
    <p style={{
      fontSize: 11,
      fontWeight: 600,
      textTransform: "uppercase",
      letterSpacing: "0.05em",
      color: "var(--color-muted)",
      margin: 0,
    }}>
      {children}
    </p>
  )
}

function ChartWrap({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <Label>{title}</Label>
      <div style={{ marginTop: 8 }}>{children}</div>
    </div>
  )
}

function fmtDate(ts: number): string {
  return new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short" })
}

const axisTick = { fontSize: 9, fill: "var(--color-muted)", fontFamily: "var(--font-mono)" }

const inputStyle: React.CSSProperties = {
  flex: 1,
  background: "var(--color-canvas)",
  border: "1px solid var(--color-line)",
  color: "var(--color-fg)",
  fontSize: 13,
  padding: "7px 10px",
  outline: "none",
  fontFamily: "var(--font-sans)",
}

const trackBtnStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  padding: "8px 14px",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
  fontFamily: "var(--font-sans)",
  transition: "background 0.1s, border-color 0.1s",
  flexShrink: 0,
}
