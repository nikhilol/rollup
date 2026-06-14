"use client"

import { useState } from "react"
import { ChevronRight, ChevronDown, AlertTriangle } from "lucide-react"
import { healthColor, trajectoryColor, trajectorySymbol } from "@/lib/ui"
import type { EnrichedNode } from "@/lib/types"

interface TreeSidebarProps {
  roots: EnrichedNode[]
  nodesById: Record<string, EnrichedNode>
  selectedId: string | null
  visibleNodeIds: Set<string> | null
  criticalIds: Set<string>
  onSelect: (id: string) => void
}

function kindAbbrev(node: EnrichedNode): string {
  switch (node.kind) {
    case "habit":
      return node.unit === "boolean" ? "☑" : (node.unit === "custom" ? (node.customUnit ?? "~").slice(0, 3) : (node.unit ?? "~"))
    case "metric":
      return node.unit === "custom" ? (node.customUnit ?? "#").slice(0, 3) : "#"
    case "task":
      return node.status === "complete" ? "✓" : node.status === "cancelled" ? "✕" : "○"
    default:
      return ""
  }
}

export function TreeSidebar({
  roots,
  nodesById,
  selectedId,
  visibleNodeIds,
  criticalIds,
  onSelect,
}: TreeSidebarProps) {
  return (
    <aside
      style={{
        width: 256,
        backgroundColor: "var(--color-surface)",
        borderRight: "1px solid var(--color-line)",
        display: "flex",
        flexDirection: "column",
        flexShrink: 0,
        overflowY: "auto",
      }}
    >
      <div
        style={{
          padding: "12px 16px 8px",
          fontSize: 10,
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          color: "var(--color-muted)",
          borderBottom: "1px solid var(--color-line)",
        }}
      >
        Nodes
      </div>
      {roots.length === 0 ? (
        <div style={{ padding: "16px", fontSize: 12, color: "var(--color-muted)" }}>
          No nodes yet.
        </div>
      ) : (
        roots.map((root) => (
          <TreeNode
            key={root.id}
            node={root}
            depth={0}
            nodesById={nodesById}
            selectedId={selectedId}
            visibleNodeIds={visibleNodeIds}
            criticalIds={criticalIds}
            onSelect={onSelect}
            defaultExpanded
          />
        ))
      )}
    </aside>
  )
}

interface TreeNodeProps {
  node: EnrichedNode
  depth: number
  nodesById: Record<string, EnrichedNode>
  selectedId: string | null
  visibleNodeIds: Set<string> | null
  criticalIds: Set<string>
  onSelect: (id: string) => void
  defaultExpanded?: boolean
}

function TreeNode({
  node,
  depth,
  nodesById,
  selectedId,
  visibleNodeIds,
  criticalIds,
  onSelect,
  defaultExpanded = false,
}: TreeNodeProps) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const hasChildren = node.childIds.length > 0
  const isSelected = node.id === selectedId
  const isCritical = criticalIds.has(node.id)
  const isTracked = node.kind !== "area" && node.kind !== "root"
  const isOutOfScope = visibleNodeIds !== null && !visibleNodeIds.has(node.id)
  const score = Math.round(node.computedHealthScore)
  const color = healthColor(score)
  const tColor = trajectoryColor(node.computedTrajectory)
  const tSym = trajectorySymbol(node.computedTrajectory)

  const children = node.childIds
    .map((id) => nodesById[id])
    .filter(Boolean) as EnrichedNode[]

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 4,
          paddingLeft: 8 + depth * 14,
          paddingRight: 8,
          paddingTop: 4,
          paddingBottom: 4,
          cursor: "pointer",
          userSelect: "none",
          backgroundColor: isSelected ? "var(--color-card)" : "transparent",
          borderLeft: `2px solid ${isSelected ? "var(--color-accent)" : "transparent"}`,
          transition: "background 0.1s, opacity 0.15s",
          opacity: isOutOfScope ? 0.35 : 1,
        }}
        onClick={() => onSelect(node.id)}
        onMouseEnter={(e) => {
          if (!isSelected)
            (e.currentTarget as HTMLDivElement).style.backgroundColor = "rgba(33,38,45,0.6)"
        }}
        onMouseLeave={(e) => {
          if (!isSelected)
            (e.currentTarget as HTMLDivElement).style.backgroundColor = "transparent"
        }}
      >
        {/* Expand toggle */}
        <button
          style={{
            width: 16,
            height: 16,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            background: "none",
            border: "none",
            cursor: "pointer",
            color: "var(--color-muted)",
            padding: 0,
          }}
          onClick={(e) => {
            e.stopPropagation()
            setExpanded((v) => !v)
          }}
        >
          {hasChildren ? (
            expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />
          ) : null}
        </button>

        {/* Health dot */}
        <div
          style={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            background: color,
            flexShrink: 0,
          }}
        />

        {/* Name */}
        <span
          style={{
            flex: 1,
            fontSize: 12,
            color: "var(--color-fg)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {node.name}
        </span>

        {/* Tracking type abbrev */}
        {isTracked && (
          <span style={{ fontSize: 9, fontFamily: "var(--font-mono)", color: "var(--color-accent)", flexShrink: 0 }}>
            {kindAbbrev(node)}
          </span>
        )}

        {/* Critical indicator */}
        {isCritical && (
          <AlertTriangle size={10} style={{ color: "var(--color-warn)", flexShrink: 0 }} />
        )}

        {/* Score */}
        <span
          style={{
            fontSize: 11,
            fontFamily: "var(--font-mono)",
            color: "var(--color-muted)",
            minWidth: 20,
            textAlign: "right",
            flexShrink: 0,
          }}
        >
          {score}
        </span>

        {/* Trajectory */}
        <span
          style={{
            fontSize: 11,
            color: tColor,
            minWidth: 10,
            textAlign: "right",
            flexShrink: 0,
          }}
        >
          {tSym}
        </span>
      </div>

      {expanded && hasChildren && (
        <div>
          {children.map((child) => (
            <TreeNode
              key={child.id}
              node={child}
              depth={depth + 1}
              nodesById={nodesById}
              selectedId={selectedId}
              visibleNodeIds={visibleNodeIds}
              criticalIds={criticalIds}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  )
}
