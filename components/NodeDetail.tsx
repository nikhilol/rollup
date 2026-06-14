"use client"

import {
  ChevronRight,
  Clock,
  Zap,
  DollarSign,
  ArrowRight,
  ArrowLeft,
  TrendingUp,
  TrendingDown,
  Minus,
} from "lucide-react"
import {
  healthColor,
  healthLabel,
  trajectoryColor,
  trajectoryLabel,
  trajectorySymbol,
} from "@/lib/ui"
import type { EnrichedNode } from "@/lib/types"

interface NodeDetailProps {
  node: EnrichedNode
  nodesById: Record<string, EnrichedNode>
  onNavigate: (id: string) => void
}

export function NodeDetail({ node, nodesById, onNavigate }: NodeDetailProps) {
  const score = Math.round(node.computedHealthScore)
  const color = healthColor(score)
  const tColor = trajectoryColor(node.computedTrajectory)
  const res = node.computedResourceConsumption

  // Metric progress values — used to show outcome measurement inline
  const rawMetricCurrent = node.kind === "metric" && node.targetValue != null ? node.currentState : undefined
  const metricCurrent =
    typeof rawMetricCurrent === "number" ? rawMetricCurrent :
    typeof rawMetricCurrent === "string" ? parseFloat(rawMetricCurrent) : NaN
  const hasMetricValue = node.kind === "metric" && node.targetValue != null && !isNaN(metricCurrent)
  const metricUnit =
    node.unit === "custom" ? (node.customUnit ? ` ${node.customUnit}` : "") :
    node.unit && node.unit !== "boolean" ? ` ${node.unit}` : ""

  // Build breadcrumb
  const breadcrumb: EnrichedNode[] = []
  let current: EnrichedNode | undefined = node
  while (current?.parentId) {
    const parent: EnrichedNode | undefined = nodesById[current.parentId]
    if (!parent) break
    breadcrumb.unshift(parent)
    current = parent
  }

  const children = node.childIds
    .map((id) => nodesById[id])
    .filter(Boolean) as EnrichedNode[]

  const dependencies = node.dependencyIds
    .map((id) => nodesById[id])
    .filter(Boolean) as EnrichedNode[]

  const dependents = node.dependentIds
    .map((id) => nodesById[id])
    .filter(Boolean) as EnrichedNode[]

  return (
    <div className="max-w-2xl space-y-6">
      {/* Breadcrumb */}
      {breadcrumb.length > 0 && (
        <nav className="flex items-center gap-1 flex-wrap">
          {breadcrumb.map((ancestor, i) => (
            <span key={ancestor.id} className="flex items-center gap-1">
              <button
                onClick={() => onNavigate(ancestor.id)}
                className="text-xs hover:underline transition-colors"
                style={{ color: "var(--color-accent)" }}
              >
                {ancestor.name}
              </button>
              <ChevronRight size={10} style={{ color: "var(--color-subtle)" }} />
            </span>
          ))}
          <span className="text-xs" style={{ color: "var(--color-muted)" }}>
            {node.name}
          </span>
        </nav>
      )}

      {/* Title + description */}
      <div>
        <h1 className="text-2xl font-bold" style={{ color: "var(--color-fg)" }}>
          {node.name}
        </h1>
        {node.description && (
          <p className="mt-1 text-sm" style={{ color: "var(--color-muted)" }}>
            {node.description}
          </p>
        )}
      </div>

      {/* Health + trajectory */}
      <div
        className="rounded-xl border p-5"
        style={{
          backgroundColor: "var(--color-card)",
          borderColor: "var(--color-line)",
        }}
      >
        {/* Outcome */}
        <div className="flex items-end gap-3 mb-3">
          <span
            className="text-4xl font-bold font-mono tabular-nums"
            style={{ color }}
          >
            {score}
          </span>
          <span
            className="text-lg mb-0.5 font-medium"
            style={{ color: "var(--color-muted)" }}
          >
            / 100
          </span>
          <span
            className="mb-0.5 text-sm font-medium px-2 py-0.5 rounded-full"
            style={{ color, backgroundColor: `${color}18` }}
          >
            {healthLabel(score)}
          </span>
          {hasMetricValue && (
            <span
              className="ml-auto mb-0.5 text-xs"
              style={{ color: "var(--color-subtle)" }}
            >
              outcome
            </span>
          )}
        </div>

        <div
          className="w-full h-2 rounded-full overflow-hidden"
          style={{ background: "var(--color-surface)", marginBottom: hasMetricValue ? 10 : 16 }}
        >
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{ width: `${score}%`, background: color }}
          />
        </div>

        {/* Metric actual value */}
        {hasMetricValue && (
          <div className="flex items-baseline gap-1 mb-4">
            {node.startValue != null && (
              <span className="text-xs" style={{ color: "var(--color-subtle)" }}>
                {node.startValue}{metricUnit} →
              </span>
            )}
            <span className="text-base font-mono font-semibold" style={{ color }}>
              {metricCurrent}{metricUnit}
            </span>
            <span className="text-sm" style={{ color: "var(--color-muted)" }}>
              / {node.targetValue}{metricUnit}
            </span>
          </div>
        )}

        {/* Divider between outcome and momentum when both are present */}
        {hasMetricValue && node.childIds.length > 0 && (
          <div className="mb-3" style={{ borderTop: "1px solid var(--color-line)" }} />
        )}

        {/* Trajectory / momentum */}
        <div className="flex items-center gap-2">
          {node.computedTrajectory === "improving" ? (
            <TrendingUp size={14} style={{ color: tColor }} />
          ) : node.computedTrajectory === "declining" ? (
            <TrendingDown size={14} style={{ color: tColor }} />
          ) : (
            <Minus size={14} style={{ color: tColor }} />
          )}
          <span className="text-sm font-medium" style={{ color: tColor }}>
            {trajectoryLabel(node.computedTrajectory)}
          </span>
          {node.childIds.length > 0 && (
            <span className="text-xs" style={{ color: "var(--color-subtle)" }}>
              · from {node.childIds.length} {hasMetricValue ? "activities" : "constituents"}
            </span>
          )}
          {hasMetricValue && node.childIds.length > 0 && (
            <span className="ml-auto text-xs" style={{ color: "var(--color-subtle)" }}>
              momentum
            </span>
          )}
        </div>
      </div>

      {/* Resources */}
      {(res.timeHoursPerWeek || res.energyLevel || res.money !== undefined) && (
        <Section title="Resources">
          <div className="flex flex-wrap gap-4">
            {res.timeHoursPerWeek !== undefined && res.timeHoursPerWeek > 0 && (
              <ResourceChip
                icon={<Clock size={13} />}
                label={`${res.timeHoursPerWeek} hrs/week`}
              />
            )}
            {res.energyLevel && (
              <ResourceChip
                icon={<Zap size={13} />}
                label={`${cap(res.energyLevel)} energy`}
              />
            )}
            {res.money !== undefined && res.money !== 0 && (
              <ResourceChip
                icon={<DollarSign size={13} />}
                label={
                  res.money < 0
                    ? `–$${Math.abs(res.money)}/mo`
                    : `+$${res.money}/mo`
                }
              />
            )}
          </div>
        </Section>
      )}

      {/* Current / Target state */}
      {(node.currentState !== undefined || node.targetState !== undefined) && (
        <Section title="State">
          <div className="grid grid-cols-2 gap-3">
            {node.currentState !== undefined && (
              <StateBox
                label="Current"
                value={node.currentState}
                accent="var(--color-muted)"
              />
            )}
            {node.targetState !== undefined && (
              <StateBox
                label="Target"
                value={node.targetState}
                accent="var(--color-accent)"
              />
            )}
          </div>
        </Section>
      )}

      {/* Tags */}
      {node.tags && node.tags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {node.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full px-2.5 py-0.5 text-xs font-medium border"
              style={{
                color: "var(--color-muted)",
                borderColor: "var(--color-line)",
                backgroundColor: "var(--color-card)",
              }}
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* Constituents */}
      {children.length > 0 && (
        <Section title={`Constituents (${children.length})`}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {children.map((child) => (
              <NodeChip
                key={child.id}
                node={child}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        </Section>
      )}

      {/* Dependencies */}
      {dependencies.length > 0 && (
        <Section title="Depends on">
          <div className="space-y-2">
            {dependencies.map((dep) => (
              <div key={dep.id} className="flex items-center gap-2">
                <ArrowLeft
                  size={12}
                  style={{ color: "var(--color-subtle)", flexShrink: 0 }}
                />
                <NodeChip node={dep} onNavigate={onNavigate} />
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs" style={{ color: "var(--color-subtle)" }}>
            This node draws from or is influenced by the above.
          </p>
        </Section>
      )}

      {/* Dependents */}
      {dependents.length > 0 && (
        <Section title="Impacts">
          <div className="space-y-2">
            {dependents.map((dep) => (
              <div key={dep.id} className="flex items-center gap-2">
                <ArrowRight
                  size={12}
                  style={{ color: "var(--color-subtle)", flexShrink: 0 }}
                />
                <NodeChip node={dep} onNavigate={onNavigate} />
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs" style={{ color: "var(--color-subtle)" }}>
            Improving this node flows up to the above.
          </p>
        </Section>
      )}
    </div>
  )
}

// ── Sub-components ────────────────────────────────────────────

function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <div>
      <h3
        className="text-xs font-semibold uppercase tracking-wider mb-3"
        style={{ color: "var(--color-muted)" }}
      >
        {title}
      </h3>
      {children}
    </div>
  )
}

function NodeChip({
  node,
  onNavigate,
}: {
  node: EnrichedNode
  onNavigate: (id: string) => void
}) {
  const score = Math.round(node.computedHealthScore)
  const color = healthColor(score)
  const tColor = trajectoryColor(node.computedTrajectory)

  return (
    <button
      onClick={() => onNavigate(node.id)}
      className="flex items-center gap-2.5 w-full rounded-lg border px-3 py-2 text-left transition-colors"
      style={{
        backgroundColor: "var(--color-card)",
        borderColor: "var(--color-line)",
      }}
      onMouseEnter={(e) =>
        ((e.currentTarget as HTMLButtonElement).style.borderColor =
          "var(--color-muted)")
      }
      onMouseLeave={(e) =>
        ((e.currentTarget as HTMLButtonElement).style.borderColor =
          "var(--color-line)")
      }
    >
      <div
        className="shrink-0 rounded-full"
        style={{ width: 7, height: 7, background: color }}
      />
      <span
        className="flex-1 text-sm truncate"
        style={{ color: "var(--color-fg)" }}
      >
        {node.name}
      </span>
      <span
        className="text-xs font-mono tabular-nums shrink-0"
        style={{ color: "var(--color-muted)" }}
      >
        {score}
      </span>
      <span className="text-xs shrink-0" style={{ color: tColor }}>
        {trajectorySymbol(node.computedTrajectory)}
      </span>
    </button>
  )
}

function ResourceChip({
  icon,
  label,
}: {
  icon: React.ReactNode
  label: string
}) {
  return (
    <div
      className="flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
      style={{
        color: "var(--color-muted)",
        borderColor: "var(--color-line)",
        backgroundColor: "var(--color-card)",
      }}
    >
      {icon}
      {label}
    </div>
  )
}

function StateBox({
  label,
  value,
  accent,
}: {
  label: string
  value: unknown
  accent: string
}) {
  const display =
    typeof value === "object" && value !== null
      ? Object.entries(value)
          .map(([k, v]) => `${k}: ${v}`)
          .join("\n")
      : String(value)

  return (
    <div
      className="rounded-lg border p-3"
      style={{
        backgroundColor: "var(--color-card)",
        borderColor: "var(--color-line)",
      }}
    >
      <div
        className="text-xs font-semibold mb-1"
        style={{ color: accent }}
      >
        {label}
      </div>
      <pre
        className="text-xs whitespace-pre-wrap break-words"
        style={{
          color: "var(--color-muted)",
          fontFamily: "var(--font-mono)",
        }}
      >
        {display}
      </pre>
    </div>
  )
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}
