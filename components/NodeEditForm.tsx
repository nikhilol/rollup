"use client"

import { useState } from "react"
import { Trash2, Save, X, ChevronRight } from "lucide-react"
import { getDescendantIds } from "@/lib/flowUtils"
import type { EnrichedNode, Trajectory, NodeKind, HabitUnit, TaskStatus, FrequencyPeriod } from "@/lib/types"

interface NodeEditFormProps {
  node?: EnrichedNode
  allNodes: EnrichedNode[]
  onSave: () => void
  onDelete?: () => void
  onCancel?: () => void
}

export function NodeEditForm({
  node,
  allNodes,
  onSave,
  onDelete,
  onCancel,
}: NodeEditFormProps) {
  const isCreate = !node

  // Core
  const [name, setName] = useState(node?.name ?? "")
  const [parentId, setParentId] = useState(() => {
    if (!node?.parentId) return ""
    const parent = allNodes.find((n) => n.id === node.parentId)
    return parent?.kind === "root" ? "" : node.parentId
  })
  const [kind, setKind] = useState<NodeKind>(node?.kind ?? "habit")
  const [unit, setUnit] = useState<HabitUnit>(node?.unit ?? "boolean")
  const [customUnit, setCustomUnit] = useState(node?.customUnit ?? "")
  const [targetFrequency, setTargetFrequency] = useState<number | "">(node?.targetFrequency ?? "")
  const [frequencyPeriod, setFrequencyPeriod] = useState<FrequencyPeriod>(node?.frequencyPeriod ?? "day")
  const [startValue, setStartValue] = useState<number | "">(node?.startValue ?? "")
  const [targetValue, setTargetValue] = useState<number | "">(node?.targetValue ?? "")
  const [status, setStatus] = useState<TaskStatus>(node?.status ?? "not_started")
  const [completion, setCompletion] = useState(node?.completion ?? 0)
  const [deadline, setDeadline] = useState(node?.deadline ?? "")

  // Details
  const [description, setDescription] = useState(node?.description ?? "")
  const [currentState, setCurrentState] = useState(
    typeof node?.currentState === "object" && node?.currentState
      ? JSON.stringify(node.currentState)
      : String(node?.currentState ?? "")
  )
  const [targetState, setTargetState] = useState(
    typeof node?.targetState === "object" && node?.targetState
      ? JSON.stringify(node.targetState)
      : String(node?.targetState ?? "")
  )
  const [tags, setTags] = useState((node?.tags ?? []).join(", "))

  // Advanced
  const [weight, setWeight] = useState(node?.weight ?? 1)
  const [trajectory, setTrajectory] = useState<Trajectory>(node?.trajectory ?? "unknown")
  const [timeHours, setTimeHours] = useState(node?.resourceConsumption.timeHoursPerWeek ?? 0)
  const [energyLevel, setEnergyLevel] = useState(node?.resourceConsumption.energyLevel ?? "")
  const [money, setMoney] = useState(node?.resourceConsumption.money ?? 0)

  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  function parseState(raw: string) {
    if (!raw.trim()) return undefined
    try { return JSON.parse(raw) } catch { return raw }
  }

  async function handleSave() {
    if (!name.trim()) return
    setSaving(true)
    setSaveError(null)
    try {
      const effectiveUnit = kind === "metric" && unit === "boolean" ? "%" : unit
      const body = {
        name: name.trim(),
        description: description.trim() || undefined,
        weight,
        trajectory: kind !== "task" ? trajectory : undefined,
        resourceConsumption: {
          ...(timeHours > 0 && { timeHoursPerWeek: timeHours }),
          ...(energyLevel && { energyLevel }),
          ...(money !== 0 && { money }),
        },
        currentState: kind !== "task" ? parseState(currentState) : undefined,
        targetState: kind !== "task" ? parseState(targetState) : undefined,
        tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
        parentId: parentId || null,
        kind,
        ...(kind === "habit" && {
          unit,
          customUnit: unit === "custom" ? customUnit.trim() || undefined : undefined,
          targetFrequency: targetFrequency !== "" ? targetFrequency : undefined,
          frequencyPeriod,
        }),
        ...(kind === "metric" && {
          unit: effectiveUnit,
          customUnit: effectiveUnit === "custom" ? customUnit.trim() || undefined : undefined,
          startValue: startValue !== "" ? startValue : undefined,
          targetValue: targetValue !== "" ? targetValue : undefined,
        }),
        ...(kind === "task" && {
          status,
          completion: status === "in_progress" ? completion : undefined,
          deadline: deadline || undefined,
        }),
      }

      const url = isCreate ? "/api/nodes" : `/api/nodes/${node!.id}`
      const method = isCreate ? "POST" : "PATCH"
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      if (res.ok) {
        onSave()
      } else {
        const data = await res.json().catch(() => ({}))
        setSaveError(data.error ?? `Save failed (${res.status})`)
      }
    } catch {
      setSaveError("Network error — please try again")
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!node) return
    setDeleting(true)
    try {
      const res = await fetch(`/api/nodes/${node.id}`, { method: "DELETE" })
      if (res.ok) {
        onDelete?.()
      } else {
        setSaveError(`Delete failed (${res.status})`)
        setConfirmDelete(false)
      }
    } catch {
      setSaveError("Network error — please try again")
      setConfirmDelete(false)
    } finally {
      setDeleting(false)
    }
  }

  const descendantIds = node ? getDescendantIds(node.id, allNodes) : new Set<string>()
  const parentOptions = allNodes.filter(
    (n) => n.id !== node?.id && !descendantIds.has(n.id) && n.kind !== "root"
  )

  const metricUnit = unit === "boolean" ? "%" : unit

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>

      {/* ── Core ─────────────────────────────────────────────────────── */}
      <Section>
        <FormField label="Name">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Node name"
            style={inputStyle}
            autoFocus={isCreate}
          />
        </FormField>

        <FormField label="Parent node">
          <select
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            style={inputStyle}
          >
            <option value="">— Root (no parent) —</option>
            {parentOptions.map((n) => (
              <option key={n.id} value={n.id}>{n.name}</option>
            ))}
          </select>
        </FormField>

        <FormField label="Kind">
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as NodeKind)}
            style={inputStyle}
          >
            <option value="area">Area — grouping, no direct tracking</option>
            <option value="habit">Habit — recurring, track consistency</option>
            <option value="metric">Metric — value you measure over time</option>
            <option value="task">Task — one-off with a finish line</option>
          </select>
        </FormField>

        {kind === "habit" && (
          <>
            <FormField label="Unit">
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as HabitUnit)}
                style={inputStyle}
              >
                <option value="boolean">Boolean — done / not done</option>
                <option value="%">Percentage</option>
                <option value="minutes">Minutes</option>
                <option value="hours">Hours</option>
                <option value="days">Days</option>
                <option value="custom">Custom…</option>
              </select>
            </FormField>
            {unit === "custom" && (
              <FormField label="Custom unit label">
                <input
                  value={customUnit}
                  onChange={(e) => setCustomUnit(e.target.value)}
                  placeholder="e.g. games, puzzles, km"
                  style={inputStyle}
                />
              </FormField>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <FormField label="Times per period">
                <input
                  type="number"
                  min={1}
                  value={targetFrequency}
                  onChange={(e) => setTargetFrequency(e.target.value === "" ? "" : Number(e.target.value))}
                  placeholder="e.g. 3"
                  style={inputStyle}
                />
              </FormField>
              <FormField label="Period">
                <select
                  value={frequencyPeriod}
                  onChange={(e) => setFrequencyPeriod(e.target.value as FrequencyPeriod)}
                  style={inputStyle}
                >
                  <option value="day">Day</option>
                  <option value="week">Week</option>
                  <option value="month">Month</option>
                </select>
              </FormField>
            </div>
          </>
        )}

        {kind === "metric" && (
          <>
            <FormField label="Unit">
              <select
                value={metricUnit}
                onChange={(e) => setUnit(e.target.value as HabitUnit)}
                style={inputStyle}
              >
                <option value="%">Percentage</option>
                <option value="minutes">Minutes</option>
                <option value="hours">Hours</option>
                <option value="days">Days</option>
                <option value="custom">Custom…</option>
              </select>
            </FormField>
            {metricUnit === "custom" && (
              <FormField label="Custom unit label">
                <input
                  value={customUnit}
                  onChange={(e) => setCustomUnit(e.target.value)}
                  placeholder="e.g. elo, £, kg"
                  style={inputStyle}
                />
              </FormField>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <FormField label="Starting value">
                <input
                  type="number"
                  value={startValue}
                  onChange={(e) => setStartValue(e.target.value === "" ? "" : Number(e.target.value))}
                  placeholder="e.g. 800"
                  style={inputStyle}
                />
              </FormField>
              <FormField label="Target">
                <input
                  type="number"
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value === "" ? "" : Number(e.target.value))}
                  placeholder="e.g. 1500"
                  style={inputStyle}
                />
              </FormField>
            </div>
          </>
        )}

        {kind === "task" && (
          <>
            <FormField label="Status">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                style={inputStyle}
              >
                <option value="not_started">Not started</option>
                <option value="in_progress">In progress</option>
                <option value="complete">Complete</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </FormField>
            {status === "in_progress" && (
              <FormField label={`Completion — ${completion}%`}>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={completion}
                  onChange={(e) => setCompletion(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "var(--color-go)" }}
                />
              </FormField>
            )}
            <FormField label="Deadline (optional)">
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                style={inputStyle}
              />
            </FormField>
          </>
        )}
      </Section>

      {/* ── Details ──────────────────────────────────────────────────── */}
      <Collapsible label="Details" defaultOpen={!!node?.description}>
        <Section>
          <FormField label="Description">
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What does this represent?"
              rows={2}
              style={{ ...inputStyle, resize: "vertical" }}
            />
          </FormField>

          {kind !== "task" && kind !== "metric" && (
            <>
              <FormField label="Current state">
                <input
                  value={currentState}
                  onChange={(e) => setCurrentState(e.target.value)}
                  placeholder="Where things are now"
                  style={inputStyle}
                />
              </FormField>
              <FormField label="Target state">
                <input
                  value={targetState}
                  onChange={(e) => setTargetState(e.target.value)}
                  placeholder="Where you want to be"
                  style={inputStyle}
                />
              </FormField>
            </>
          )}

          <FormField label="Tags (comma-separated)">
            <input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="work, health, priority"
              style={inputStyle}
            />
          </FormField>
        </Section>
      </Collapsible>

      {/* ── Advanced ─────────────────────────────────────────────────── */}
      <Collapsible label="Advanced" defaultOpen={false}>
        <Section>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <FormField label="Weight">
              <input
                type="number"
                step={0.1}
                min={0}
                value={weight}
                onChange={(e) => setWeight(Number(e.target.value))}
                style={inputStyle}
              />
            </FormField>

            {kind !== "task" && (
              <FormField label="Trajectory">
                <select
                  value={trajectory}
                  onChange={(e) => setTrajectory(e.target.value as Trajectory)}
                  style={inputStyle}
                >
                  <option value="unknown">Unknown</option>
                  <option value="improving">↑ Improving</option>
                  <option value="stagnating">→ Stagnating</option>
                  <option value="declining">↓ Declining</option>
                </select>
              </FormField>
            )}
          </div>

          <div style={{
            fontSize: 11,
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            color: "var(--color-muted)",
            paddingBottom: 4,
            borderBottom: "1px solid var(--color-line)",
          }}>
            Resources
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <FormField label="Hrs/week">
              <input
                type="number"
                min={0}
                step={0.5}
                value={timeHours}
                onChange={(e) => setTimeHours(Number(e.target.value))}
                style={inputStyle}
              />
            </FormField>
            <FormField label="Energy">
              <select
                value={energyLevel}
                onChange={(e) => setEnergyLevel(e.target.value)}
                style={inputStyle}
              >
                <option value="">—</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </FormField>
            <FormField label="$/month">
              <input
                type="number"
                step={10}
                value={money}
                onChange={(e) => setMoney(Number(e.target.value))}
                style={inputStyle}
              />
            </FormField>
          </div>
        </Section>
      </Collapsible>

      {/* ── Actions ──────────────────────────────────────────────────── */}
      <div style={{ padding: "12px 16px", borderTop: "1px solid var(--color-line)", display: "flex", flexDirection: "column", gap: 8 }}>
        {saveError && (
          <div style={{
            fontSize: 12,
            color: "var(--color-stop)",
            background: "rgba(245,82,91,0.1)",
            border: "1px solid rgba(245,82,91,0.3)",
            padding: "6px 10px",
          }}>
            {saveError}
          </div>
        )}
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={handleSave}
            disabled={saving || !name.trim()}
            style={{
              ...btnStyle,
              background: "var(--color-card)",
              border: "1px solid var(--color-go)",
              color: "var(--color-go)",
              opacity: saving || !name.trim() ? 0.5 : 1,
              flex: 1,
            }}
          >
            <Save size={13} />
            {saving ? "Saving…" : isCreate ? "Create" : "Save changes"}
          </button>

          {onCancel && (
            <button
              onClick={onCancel}
              style={{ ...btnStyle, background: "var(--color-card)", border: "1px solid var(--color-line)" }}
            >
              <X size={13} />
            </button>
          )}
        </div>

        {!isCreate && onDelete && (
          confirmDelete ? (
            <div style={{ display: "flex", gap: 8 }}>
              <button
                onClick={handleDelete}
                disabled={deleting}
                style={{ ...btnStyle, background: "var(--color-canvas)", border: "1px solid var(--color-stop)", color: "var(--color-stop)", flex: 1 }}
              >
                {deleting ? "Deleting…" : "Confirm delete"}
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                style={{ ...btnStyle, background: "var(--color-card)", border: "1px solid var(--color-line)" }}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmDelete(true)}
              style={{
                ...btnStyle,
                background: "transparent",
                color: "var(--color-stop)",
                border: "1px solid rgba(248,81,73,0.3)",
                width: "100%",
              }}
            >
              <Trash2 size={13} />
              Delete node
            </button>
          )
        )}
      </div>
    </div>
  )
}

// ── Collapsible section ───────────────────────────────────────────────

function Collapsible({
  label,
  defaultOpen = false,
  children,
}: {
  label: string
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div style={{ borderTop: "1px solid var(--color-line)" }}>
      <button
        onClick={() => setOpen((v) => !v)}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          width: "100%",
          padding: "10px 16px",
          background: "none",
          border: "none",
          cursor: "pointer",
          fontFamily: "var(--font-sans)",
        }}
      >
        <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--color-muted)" }}>
          {label}
        </span>
        <ChevronRight
          size={13}
          style={{
            color: "var(--color-subtle)",
            transform: open ? "rotate(90deg)" : "rotate(0deg)",
            transition: "transform 0.15s",
          }}
        />
      </button>
      {open && children}
    </div>
  )
}

function Section({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ padding: "4px 16px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
      {children}
    </div>
  )
}

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={{
        display: "block",
        fontSize: 11,
        fontWeight: 600,
        textTransform: "uppercase",
        letterSpacing: "0.05em",
        color: "var(--color-muted)",
        marginBottom: 4,
      }}>
        {label}
      </label>
      {children}
    </div>
  )
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  background: "var(--color-canvas)",
  border: "1px solid var(--color-line)",
  color: "var(--color-fg)",
  fontSize: 13,
  padding: "6px 10px",
  fontFamily: "var(--font-sans)",
  outline: "none",
}

const btnStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  border: "none",
  padding: "7px 14px",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
  fontFamily: "var(--font-sans)",
  color: "var(--color-fg)",
}
