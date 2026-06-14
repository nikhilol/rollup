"use client"

import { useState, useEffect } from "react"
import { ChevronRight, TrendingUp, TrendingDown, Minus, Clock, Zap, DollarSign, ArrowRight, ArrowLeft, Sparkles, Plus } from "lucide-react"
import { healthColor, healthLabel, trajectoryColor, trajectoryLabel, trajectorySymbol } from "@/lib/ui"
import { NodeEditForm } from "@/components/NodeEditForm"
import { TrackPanel } from "@/components/TrackPanel"
import type { EnrichedNode, TaskStatus } from "@/lib/types"
import type { BreakdownNode } from "@/app/api/ai/breakdown/route"

interface RightPanelProps {
  node: EnrichedNode
  allNodes: EnrichedNode[]
  nodesById: Record<string, EnrichedNode>
  onNavigate: (id: string) => void
  onRefresh: () => void
  onDeselect: () => void
  onBreakdown?: (parentId: string, nodes: BreakdownNode[]) => Promise<void>
}

type Tab = "overview" | "edit" | "track" | "progress"

function defaultTab(node: EnrichedNode): Tab {
  if (node.kind === "habit" || node.kind === "metric") return "track"
  if (node.kind === "task") return "progress"
  return "overview"
}

function kindLabel(node: EnrichedNode): string {
  const unitStr = node.unit === "custom" ? (node.customUnit ?? "custom") : node.unit
  switch (node.kind) {
    case "root":   return "Root"
    case "habit":  return unitStr ? `Habit · ${unitStr}` : "Habit"
    case "metric": return unitStr ? `Metric · ${unitStr}` : "Metric"
    case "task":   return "Task"
    case "area":   return "Area"
  }
}

const STATUS_LABELS: Record<TaskStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  complete:    "Complete",
  cancelled:   "Cancelled",
}

const STATUS_COLORS: Record<TaskStatus, string> = {
  not_started: "var(--color-subtle)",
  in_progress: "var(--color-accent)",
  complete:    "var(--color-go)",
  cancelled:   "var(--color-stop)",
}

export function RightPanel({
  node,
  allNodes,
  nodesById,
  onNavigate,
  onRefresh,
  onDeselect,
  onBreakdown,
}: RightPanelProps) {
  const [tab, setTab] = useState<Tab>(defaultTab(node))

  useEffect(() => {
    setTab(defaultTab(node))
  }, [node.id, node.kind])

  const isRoot = node.kind === "root"
  const tabs: { key: Tab; label: string; show: boolean }[] = [
    { key: "overview",  label: "Overview",  show: true },
    { key: "edit",      label: "Edit",      show: !isRoot },
    { key: "track",     label: "Track",     show: !isRoot && (node.kind === "habit" || node.kind === "metric") },
    { key: "progress",  label: "Progress",  show: !isRoot && node.kind === "task" },
  ]

  function handleSave() {
    onRefresh()
    setTab("overview")
  }

  function handleDelete() {
    onDeselect()
    onRefresh()
  }

  return (
    <aside
      style={{
        width: 360,
        borderLeft: "1px solid var(--color-line)",
        background: "var(--color-surface)",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        flexShrink: 0,
      }}
    >
      {/* Tab bar */}
      <div
        style={{
          display: "flex",
          borderBottom: "1px solid var(--color-line)",
          padding: "0 16px",
          flexShrink: 0,
        }}
      >
        {tabs
          .filter((t) => t.show)
          .map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              style={{
                padding: "10px 14px",
                fontSize: 12,
                fontWeight: 600,
                background: "none",
                border: "none",
                borderBottom: `2px solid ${tab === t.key ? "var(--color-accent)" : "transparent"}`,
                color: tab === t.key ? "var(--color-fg)" : "var(--color-muted)",
                cursor: "pointer",
                fontFamily: "var(--font-sans)",
                transition: "color 0.1s",
              }}
            >
              {t.label}
            </button>
          ))}
      </div>

      {/* Tab content */}
      <div style={{ flex: 1, overflowY: "auto", padding: tab === "edit" ? 0 : 20 }}>
        {tab === "overview" && (
          <OverviewTab
            node={node}
            nodesById={nodesById}
            onNavigate={onNavigate}
            onGoToTrack={
              node.kind === "habit" || node.kind === "metric"
                ? () => setTab("track")
                : node.kind === "task"
                ? () => setTab("progress")
                : undefined
            }
          />
        )}
        {tab === "edit" && (
          <NodeEditForm
            node={node}
            allNodes={allNodes}
            onSave={handleSave}
            onDelete={handleDelete}
          />
        )}
        {tab === "track" && (node.kind === "habit" || node.kind === "metric") && (
          <TrackPanel node={node} onRefresh={onRefresh} />
        )}
        {tab === "progress" && node.kind === "task" && (
          <TrackPanel node={node} onRefresh={onRefresh} />
        )}

        {/* Breakdown section — flows after tab content */}
        {onBreakdown && node.kind !== "root" && tab !== "edit" && node.childIds.length === 0 && (
          <BreakdownSection node={node} onBreakdown={(nodes) => onBreakdown(node.id, nodes)} />
        )}
      </div>
    </aside>
  )
}

// ── Overview tab ──────────────────────────────────────────────────────

function OverviewTab({
  node,
  nodesById,
  onNavigate,
  onGoToTrack,
}: {
  node: EnrichedNode
  nodesById: Record<string, EnrichedNode>
  onNavigate: (id: string) => void
  onGoToTrack?: () => void
}) {
  const score = Math.round(node.computedHealthScore)
  const color = healthColor(score)
  const res = node.computedResourceConsumption
  const taskStatus = node.status

  const breadcrumb: EnrichedNode[] = []
  let cur: EnrichedNode | undefined = node
  while (cur?.parentId) {
    const p: EnrichedNode | undefined = nodesById[cur.parentId]
    if (!p || p.kind === "root") break
    breadcrumb.unshift(p)
    cur = p
  }

  const children = node.childIds.map((id) => nodesById[id]).filter(Boolean) as EnrichedNode[]
  const deps = node.dependencyIds.map((id) => nodesById[id]).filter(Boolean) as EnrichedNode[]
  const dependents = node.dependentIds.map((id) => nodesById[id]).filter(Boolean) as EnrichedNode[]

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Breadcrumb */}
      {breadcrumb.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
          {breadcrumb.map((a) => (
            <span key={a.id} style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <button
                onClick={() => onNavigate(a.id)}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--color-accent)",
                  fontSize: 11,
                  cursor: "pointer",
                  padding: 0,
                  fontFamily: "var(--font-sans)",
                }}
              >
                {a.name}
              </button>
              <ChevronRight size={10} style={{ color: "var(--color-subtle)" }} />
            </span>
          ))}
          <span style={{ fontSize: 11, color: "var(--color-muted)" }}>{node.name}</span>
        </div>
      )}

      {/* Name */}
      <div>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: "var(--color-fg)", margin: 0 }}>
          {node.name}
        </h2>
        {node.description && (
          <p style={{ fontSize: 12, color: "var(--color-muted)", marginTop: 4 }}>
            {node.description}
          </p>
        )}
      </div>

      {/* Status card — varies by kind */}
      <div style={{ background: "var(--color-card)", border: "1px solid var(--color-line)", padding: "14px 16px" }}>
        {node.kind === "area" && (
          <>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 10 }}>
              <span style={{ fontSize: 36, fontWeight: 800, fontFamily: "var(--font-mono)", color }}>{score}</span>
              <span style={{ fontSize: 16, color: "var(--color-muted)" }}>/ 100</span>
              <span style={{ fontSize: 11, fontWeight: 600, color, background: `${color}18`, padding: "2px 8px", border: `1px solid ${color}33` }}>
                {healthLabel(score)}
              </span>
            </div>
            <div style={{ height: 4, background: "rgba(255,255,255,0.07)", overflow: "hidden", marginBottom: 10 }}>
              <div style={{ height: "100%", width: `${score}%`, background: color }} />
            </div>
            <TrajectoryRow node={node} />
          </>
        )}

        {node.kind === "task" && (
          <>
            {taskStatus && (
              <span style={{ fontSize: 12, fontWeight: 600, color: STATUS_COLORS[taskStatus], padding: "2px 8px", background: `${STATUS_COLORS[taskStatus]}18`, border: `1px solid ${STATUS_COLORS[taskStatus]}33` }}>
                {STATUS_LABELS[taskStatus]}
              </span>
            )}
            {node.status === "in_progress" && node.completion != null && (
              <div style={{ marginTop: 10 }}>
                <div style={{ height: 4, background: "rgba(255,255,255,0.07)", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${node.completion}%`, background: color }} />
                </div>
                <span style={{ fontSize: 11, color: "var(--color-muted)", marginTop: 4, display: "block" }}>{node.completion}% complete</span>
              </div>
            )}
          </>
        )}

        {node.kind === "habit" && (
          <>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 10 }}>
              <span style={{ fontSize: 36, fontWeight: 800, fontFamily: "var(--font-mono)", color }}>{score}</span>
              <span style={{ fontSize: 14, color: "var(--color-muted)" }}>% consistent</span>
            </div>
            <div style={{ height: 4, background: "rgba(255,255,255,0.07)", overflow: "hidden", marginBottom: 10 }}>
              <div style={{ height: "100%", width: `${score}%`, background: color }} />
            </div>
            {node.targetFrequency && node.frequencyPeriod && (
              <p style={{ fontSize: 11, color: "var(--color-muted)", marginBottom: 8 }}>
                Target: {node.targetFrequency}× per {node.frequencyPeriod}
              </p>
            )}
            <TrajectoryRow node={node} />
          </>
        )}

        {node.kind === "metric" && (
          <>
            {node.currentState != null && (
              <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 10 }}>
                <span style={{ fontSize: 36, fontWeight: 800, fontFamily: "var(--font-mono)", color: "var(--color-fg)" }}>
                  {String(node.currentState)}
                </span>
                {node.unit === "custom" ? (
                  <span style={{ fontSize: 14, color: "var(--color-muted)" }}>{node.customUnit}</span>
                ) : node.unit && node.unit !== "%" ? (
                  <span style={{ fontSize: 14, color: "var(--color-muted)" }}>{node.unit}</span>
                ) : null}
              </div>
            )}
            {node.targetValue != null && (
              <div style={{ marginBottom: 10 }}>
                <div style={{ height: 4, background: "rgba(255,255,255,0.07)", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${score}%`, background: color }} />
                </div>
                <p style={{ fontSize: 11, color: "var(--color-muted)", marginTop: 4 }}>
                  {score}% toward target of {node.targetValue}{node.startValue != null ? ` (from ${node.startValue})` : ""}
                </p>
              </div>
            )}
            <TrajectoryRow node={node} />
          </>
        )}
      </div>

      {/* Kind + track action */}
      <Section label="Kind">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{
            fontSize: 11,
            fontFamily: "var(--font-mono)",
            color: "var(--color-accent)",
            border: "1px solid var(--color-line)",
            padding: "3px 8px",
          }}>
            {kindLabel(node)}
          </span>
          {onGoToTrack && (
            <button
              onClick={onGoToTrack}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                background: "none",
                border: "1px solid var(--color-line)",
                color: "var(--color-muted)",
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
                padding: "3px 10px",
                fontFamily: "var(--font-sans)",
              }}
            >
              {node.kind === "task" ? "Update progress →" : "Log data →"}
            </button>
          )}
        </div>
        {/* Deadline for tasks */}
        {node.kind === "task" && node.deadline && (
          <p style={{ marginTop: 6, fontSize: 11, color: "var(--color-muted)" }}>
            Deadline: {new Date(node.deadline).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
          </p>
        )}
        {/* Completion for in-progress tasks */}
        {node.kind === "task" && node.status === "in_progress" && node.completion != null && (
          <div style={{ marginTop: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
              <span style={{ fontSize: 11, color: "var(--color-muted)" }}>Completion</span>
              <span style={{ fontSize: 11, fontFamily: "var(--font-mono)", color: "var(--color-fg)" }}>{node.completion}%</span>
            </div>
            <div style={{ height: 4, background: "var(--color-card)" }}>
              <div style={{ height: "100%", width: `${node.completion}%`, background: "var(--color-accent)" }} />
            </div>
          </div>
        )}
      </Section>

      {/* Resources */}
      {(res.timeHoursPerWeek || res.energyLevel || res.money !== undefined) && (
        <Section label="Resources">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {res.timeHoursPerWeek !== undefined && res.timeHoursPerWeek > 0 && (
              <Chip icon={<Clock size={11} />} label={`${res.timeHoursPerWeek} hrs/wk`} />
            )}
            {res.energyLevel && (
              <Chip icon={<Zap size={11} />} label={`${cap(res.energyLevel)} energy`} />
            )}
            {res.money !== undefined && res.money !== 0 && (
              <Chip
                icon={<DollarSign size={11} />}
                label={res.money < 0 ? `-$${Math.abs(res.money)}/mo` : `+$${res.money}/mo`}
              />
            )}
          </div>
        </Section>
      )}

      {/* State — not shown for tasks */}
      {node.kind !== "task" && node.kind !== "metric" && (node.currentState !== undefined || node.targetState !== undefined) && (
        <Section label="State">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {node.currentState !== undefined && (
              <StateBox label="Current" value={node.currentState} color="var(--color-muted)" />
            )}
            {node.targetState !== undefined && (
              <StateBox label="Target" value={node.targetState} color="var(--color-accent)" />
            )}
          </div>
        </Section>
      )}

      {/* Tags */}
      {node.tags && node.tags.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          {node.tags.map((tag) => (
            <span
              key={tag}
              style={{
                fontSize: 11,
                fontWeight: 500,
                color: "var(--color-muted)",
                background: "var(--color-card)",
                border: "1px solid var(--color-line)",
                padding: "2px 8px",
              }}
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* Constituents */}
      {children.length > 0 && (
        <Section label={`Constituents (${children.length})`}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {children.map((child) => (
              <NodeCard key={child.id} node={child} onClick={() => onNavigate(child.id)} />
            ))}
          </div>
        </Section>
      )}

      {/* Dependencies */}
      {deps.length > 0 && (
        <Section label="Depends on">
          <div style={{ display: "flex", flexDirection: "column" }}>
            {deps.map((dep) => (
              <div key={dep.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <ArrowLeft size={11} style={{ color: "var(--color-subtle)", flexShrink: 0 }} />
                <NodeCard node={dep} onClick={() => onNavigate(dep.id)} />
              </div>
            ))}
          </div>
          <p style={{ marginTop: 8, fontSize: 11, color: "var(--color-subtle)" }}>
            Improving these flows up to this node.
          </p>
        </Section>
      )}

      {/* Dependents */}
      {dependents.length > 0 && (
        <Section label="Impacts">
          <div style={{ display: "flex", flexDirection: "column" }}>
            {dependents.map((dep) => (
              <div key={dep.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <ArrowRight size={11} style={{ color: "var(--color-subtle)", flexShrink: 0 }} />
                <NodeCard node={dep} onClick={() => onNavigate(dep.id)} />
              </div>
            ))}
          </div>
        </Section>
      )}

    </div>
  )
}

// ── Breakdown section ─────────────────────────────────────────────────

type BreakdownState = "idle" | "loading" | "preview" | "applying"

const KIND_COLORS: Record<string, string> = {
  habit: "var(--color-accent)",
  task: "#a78bfa",
  metric: "#34d399",
  area: "var(--color-muted)",
}

// Stagger delays so ghosts shimmer in a wave rather than all at once
const GHOST_DELAYS = ["0ms", "180ms", "360ms", "540ms"]

function BreakdownSection({
  node,
  onBreakdown,
}: {
  node: EnrichedNode
  onBreakdown: (nodes: BreakdownNode[]) => Promise<void>
}) {
  const [state, setState] = useState<BreakdownState>("idle")
  const [suggestions, setSuggestions] = useState<BreakdownNode[]>([])
  const [applyingIdx, setApplyingIdx] = useState<number>(-1)

  async function handleFetch() {
    setState("loading")
    try {
      const res = await fetch("/api/ai/breakdown", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ node }),
      })
      const data = await res.json()
      setSuggestions(data.nodes ?? [])
      setState("preview")
    } catch {
      setState("idle")
    }
  }

  async function handleApply() {
    setState("applying")
    for (let i = 0; i < suggestions.length; i++) {
      setApplyingIdx(i)
      await onBreakdown([suggestions[i]])
      await new Promise((r) => setTimeout(r, 120))
    }
    setApplyingIdx(-1)
    setState("idle")
    setSuggestions([])
  }

  const isLoading = state === "loading"
  const showGhosts = state === "idle" || state === "loading"
  const showSuggestions = state === "preview" || state === "applying"

  return (
    <div style={{ borderTop: "1px solid var(--color-line)", paddingTop: 20, marginTop: 20 }}>

      {/* Button — shown in idle + loading */}
      {(state === "idle" || state === "loading") && (
        <button
          onClick={state === "idle" ? handleFetch : undefined}
          disabled={isLoading}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            width: "100%",
            padding: "11px 14px",
            background: "var(--color-card)",
            border: "1px solid var(--color-accent)",
            color: "var(--color-accent)",
            fontSize: 12,
            fontWeight: 600,
            cursor: isLoading ? "default" : "pointer",
            fontFamily: "var(--font-sans)",
            transition: "background 0.15s, color 0.15s",
          }}
          onMouseEnter={(e) => {
            if (!isLoading) {
              e.currentTarget.style.background = "color-mix(in srgb, var(--color-accent) 12%, var(--color-card))"
              e.currentTarget.style.color = "var(--color-fg)"
            }
          }}
          onMouseLeave={(e) => {
            if (!isLoading) {
              e.currentTarget.style.background = "var(--color-card)"
              e.currentTarget.style.color = "var(--color-accent)"
            }
          }}
        >
          <Sparkles
            size={13}
            style={isLoading ? { animation: "ghost-shimmer 0.8s ease-in-out infinite" } : undefined}
          />
          {isLoading ? "Thinking…" : "Break this down"}
        </button>
      )}

      {/* Ghost rows — always visible in idle/loading; shimmer when loading */}
      {showGhosts && (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {[0, 1, 2, 3].map((i) => (
            <GhostRow
              key={i}
              baseOpacity={0.38 - i * 0.07}
              shimmer={isLoading}
              delay={GHOST_DELAYS[i]}
            />
          ))}
        </div>
      )}

      {/* Suggestions — shown in preview/applying */}
      {showSuggestions && suggestions.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column" }}>
          <p style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--color-muted)", marginBottom: 8 }}>
            Suggested breakdown
          </p>
          {suggestions.map((s, i) => {
            const materialised = state === "applying" && i < applyingIdx
            const isCurrent = state === "applying" && i === applyingIdx
            return (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 10,
                  padding: "9px 12px",
                  background: "var(--color-card)",
                  border: "1px solid var(--color-line)",
                  borderTop: i > 0 ? "none" : undefined,
                  opacity: isCurrent ? 0.5 : materialised ? 1 : 1,
                  transition: "opacity 0.3s",
                }}
              >
                <div style={{
                  width: 6, height: 6, borderRadius: "50%",
                  background: KIND_COLORS[s.kind] ?? "var(--color-muted)",
                  flexShrink: 0, marginTop: 4,
                }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 12, fontWeight: 600, color: "var(--color-fg)", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {s.name}
                  </p>
                  <p style={{ fontSize: 11, color: "var(--color-muted)", margin: "2px 0 0", lineHeight: 1.4 }}>
                    {s.description}
                  </p>
                </div>
                <span style={{ fontSize: 10, fontFamily: "var(--font-mono)", color: KIND_COLORS[s.kind] ?? "var(--color-muted)", flexShrink: 0, paddingTop: 2 }}>
                  {s.kind}
                </span>
              </div>
            )
          })}

          {state === "preview" && (
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <button
                onClick={handleApply}
                style={{
                  flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                  padding: "8px 14px", background: "var(--color-accent)", border: "none",
                  color: "#000", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "var(--font-sans)",
                }}
              >
                <Plus size={13} />
                Add all to graph
              </button>
              <button
                onClick={() => { setState("idle"); setSuggestions([]) }}
                style={{
                  padding: "8px 14px", background: "none", border: "1px solid var(--color-line)",
                  color: "var(--color-muted)", fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "var(--font-sans)",
                }}
              >
                Dismiss
              </button>
            </div>
          )}

          {state === "applying" && (
            <div style={{ marginTop: 10, padding: "8px 14px", background: "var(--color-card)", border: "1px solid var(--color-line)" }}>
              <span style={{ fontSize: 12, color: "var(--color-muted)" }}>Adding nodes…</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function GhostRow({
  baseOpacity,
  shimmer,
  delay,
}: {
  baseOpacity: number
  shimmer: boolean
  delay: string
}) {
  return (
    <div
      className={shimmer ? "ghost-shimmer" : undefined}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "9px 12px",
        border: "1px dashed var(--color-line)",
        borderTop: "none",
        // CSS custom property drives the keyframe amplitude
        ["--ghost-base-opacity" as string]: baseOpacity,
        opacity: baseOpacity,
        animationDelay: shimmer ? delay : undefined,
      }}
    >
      <div style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--color-line)", flexShrink: 0 }} />
      <div style={{ flex: 1, height: 10, background: "var(--color-card)", borderRadius: 2 }} />
      <div style={{ width: 32, height: 10, background: "var(--color-card)", borderRadius: 2 }} />
    </div>
  )
}

// ── Shared sub-components ─────────────────────────────────────────────

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--color-muted)", marginBottom: 8 }}>
        {label}
      </p>
      {children}
    </div>
  )
}

function NodeCard({ node, onClick }: { node: EnrichedNode; onClick: () => void }) {
  const score = Math.round(node.computedHealthScore)
  const color = healthColor(score)
  return (
    <button
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        width: "100%",
        background: "var(--color-card)",
        border: "1px solid var(--color-line)",
        borderTop: "none",
        padding: "7px 10px",
        cursor: "pointer",
        textAlign: "left",
        transition: "background 0.1s",
        fontFamily: "var(--font-sans)",
      }}
      onMouseEnter={(e) => ((e.currentTarget as HTMLButtonElement).style.background = "var(--color-card)")}
      onMouseLeave={(e) => ((e.currentTarget as HTMLButtonElement).style.background = "var(--color-card)")}
    >
      <div style={{ width: 6, height: 6, borderRadius: "50%", background: color, flexShrink: 0 }} />
      <span style={{ flex: 1, fontSize: 12, color: "var(--color-fg)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {node.name}
      </span>
      <span style={{ fontSize: 11, fontFamily: "var(--font-mono)", color }}>{score}</span>
      <span style={{ fontSize: 11, color: trajectoryColor(node.computedTrajectory) }}>
        {trajectorySymbol(node.computedTrajectory)}
      </span>
    </button>
  )
}

function Chip({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <div style={{
      display: "flex",
      alignItems: "center",
      gap: 5,
      fontSize: 11,
      fontWeight: 500,
      color: "var(--color-muted)",
      background: "var(--color-card)",
      border: "1px solid var(--color-line)",
      padding: "3px 8px",
    }}>
      {icon}
      {label}
    </div>
  )
}

function StateBox({ label, value, color }: { label: string; value: unknown; color: string }) {
  const display =
    typeof value === "object" && value !== null
      ? Object.entries(value as Record<string, unknown>)
          .map(([k, v]) => `${k}: ${v}`)
          .join("\n")
      : String(value)
  return (
    <div style={{ background: "var(--color-card)", border: "1px solid var(--color-line)", padding: "8px 10px" }}>
      <p style={{ fontSize: 10, fontWeight: 700, color, marginBottom: 4 }}>{label}</p>
      <pre style={{ fontSize: 11, color: "var(--color-muted)", fontFamily: "var(--font-mono)", whiteSpace: "pre-wrap", wordBreak: "break-word", margin: 0 }}>
        {display}
      </pre>
    </div>
  )
}

function TrajectoryRow({ node }: { node: EnrichedNode }) {
  const tColor = trajectoryColor(node.computedTrajectory)
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      {node.computedTrajectory === "improving" ? (
        <TrendingUp size={13} style={{ color: tColor }} />
      ) : node.computedTrajectory === "declining" ? (
        <TrendingDown size={13} style={{ color: tColor }} />
      ) : (
        <Minus size={13} style={{ color: tColor }} />
      )}
      <span style={{ fontSize: 12, fontWeight: 600, color: tColor }}>
        {trajectoryLabel(node.computedTrajectory)}
      </span>
    </div>
  )
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}
