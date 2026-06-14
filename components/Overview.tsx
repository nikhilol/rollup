"use client"

import { AlertTriangle, TrendingUp, TrendingDown, Minus } from "lucide-react"
import {
  healthColor,
  healthLabel,
  trajectoryColor,
  trajectoryLabel,
} from "@/lib/ui"
import type { EnrichedNode, GraphSummary } from "@/lib/types"

interface OverviewProps {
  summary: GraphSummary
  onSelect: (id: string) => void
}

export function Overview({ summary, onSelect }: OverviewProps) {
  const health = Math.round(summary.overallHealth)
  const color = healthColor(health)

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* Overall health */}
      <div
        className="rounded-xl border p-6"
        style={{
          backgroundColor: "var(--color-card)",
          borderColor: "var(--color-line)",
        }}
      >
        <div className="flex items-end gap-4 mb-4">
          <span
            className="text-5xl font-bold font-mono tabular-nums"
            style={{ color }}
          >
            {health}
          </span>
          <span
            className="text-xl mb-1.5 font-medium"
            style={{ color: "var(--color-muted)" }}
          >
            / 100
          </span>
          <span
            className="mb-1.5 text-sm font-medium"
            style={{ color }}
          >
            {healthLabel(health)}
          </span>
        </div>
        {/* Big health bar */}
        <div
          className="w-full h-2.5 rounded-full overflow-hidden"
          style={{ background: "var(--color-surface)" }}
        >
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{ width: `${health}%`, background: color }}
          />
        </div>
        <p className="mt-3 text-sm" style={{ color: "var(--color-muted)" }}>
          Overall life health across {summary.totalNodes} nodes
        </p>
      </div>

      {/* Domain cards */}
      <div>
        <h2
          className="text-xs font-semibold uppercase tracking-wider mb-3"
          style={{ color: "var(--color-muted)" }}
        >
          Domains
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {summary.roots.map((node) => (
            <DomainCard key={node.id} node={node} onSelect={onSelect} />
          ))}
        </div>
      </div>

      {/* Critical path */}
      {summary.criticalPath.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle size={14} style={{ color: "var(--color-warn)" }} />
            <h2
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--color-warn)" }}
            >
              Critical Path — needs attention
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {summary.criticalPath.map((node) => (
              <CriticalCard key={node.id} node={node} onSelect={onSelect} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function DomainCard({
  node,
  onSelect,
}: {
  node: EnrichedNode
  onSelect: (id: string) => void
}) {
  const score = Math.round(node.computedHealthScore)
  const color = healthColor(score)
  const tColor = trajectoryColor(node.computedTrajectory)

  return (
    <button
      onClick={() => onSelect(node.id)}
      className="text-left rounded-xl border p-4 transition-colors group"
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
      <div className="flex items-start justify-between mb-3">
        <span
          className="text-sm font-medium"
          style={{ color: "var(--color-fg)" }}
        >
          {node.name}
        </span>
        <TrajectoryChip trajectory={node.computedTrajectory} />
      </div>

      <div className="flex items-baseline gap-2 mb-2">
        <span
          className="text-2xl font-bold font-mono tabular-nums"
          style={{ color }}
        >
          {score}
        </span>
        <span className="text-xs" style={{ color: "var(--color-muted)" }}>
          / 100
        </span>
      </div>

      <div
        className="w-full h-1 rounded-full overflow-hidden"
        style={{ background: "var(--color-surface)" }}
      >
        <div
          className="h-full rounded-full"
          style={{ width: `${score}%`, background: color }}
        />
      </div>

      {node.childIds.length > 0 && (
        <p
          className="mt-2 text-xs"
          style={{ color: "var(--color-subtle)" }}
        >
          {node.childIds.length} constituents
        </p>
      )}
    </button>
  )
}

function CriticalCard({
  node,
  onSelect,
}: {
  node: EnrichedNode
  onSelect: (id: string) => void
}) {
  const score = Math.round(node.computedHealthScore)

  return (
    <button
      onClick={() => onSelect(node.id)}
      className="text-left rounded-xl border p-4 transition-colors"
      style={{
        backgroundColor: "rgba(245, 82, 91, 0.05)",
        borderColor: "rgba(245, 82, 91, 0.3)",
      }}
      onMouseEnter={(e) =>
        ((e.currentTarget as HTMLButtonElement).style.borderColor =
          "rgba(245, 82, 91, 0.6)")
      }
      onMouseLeave={(e) =>
        ((e.currentTarget as HTMLButtonElement).style.borderColor =
          "rgba(245, 82, 91, 0.3)")
      }
    >
      <div className="flex items-center gap-2 mb-1">
        <div
          className="w-2 h-2 rounded-full"
          style={{ background: "var(--color-stop)" }}
        />
        <span className="text-sm font-medium" style={{ color: "var(--color-fg)" }}>
          {node.name}
        </span>
      </div>
      <p className="text-xs" style={{ color: "var(--color-muted)" }}>
        Health {score} · {node.dependentIds.length} nodes depend on this
      </p>
    </button>
  )
}

function TrajectoryChip({ trajectory }: { trajectory: string }) {
  const color = trajectoryColor(trajectory as never)
  const label = trajectoryLabel(trajectory as never)
  const Icon =
    trajectory === "improving"
      ? TrendingUp
      : trajectory === "declining"
        ? TrendingDown
        : Minus

  return (
    <div
      className="flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
      style={{
        color,
        backgroundColor: `${color}18`,
      }}
    >
      <Icon size={10} />
      {label}
    </div>
  )
}
