"use client"

import "@xyflow/react/dist/style.css"
import { useEffect, useCallback, useRef, useMemo, useState } from "react"
import {
  ReactFlow,
  Background,
  Controls,
  useNodesState,
  useEdgesState,
  Handle,
  Position,
  BackgroundVariant,
  type NodeProps,
  type Node as RFNode,
  type Edge as RFEdge,
  type ReactFlowInstance,
} from "@xyflow/react"
import { Plus } from "lucide-react"
import { healthColor, trajectoryColor, trajectorySymbol } from "@/lib/ui"
import { filterVisible, buildRFElements, applyDagreLayout, getDescendantIds } from "@/lib/flowUtils"
import type { EnrichedNode } from "@/lib/types"

// ── Custom node data type ─────────────────────────────────────────────

type LifeNodeData = Record<string, unknown> & {
  node: EnrichedNode
  isSelected: boolean
  onSelect: (id: string) => void
  onAddChildren?: (nodeId: string, pos: { x: number; y: number }) => void
}

function kindBadge(node: EnrichedNode): string {
  switch (node.kind) {
    case "habit":
      if (node.unit === "boolean") return "☑"
      if (node.unit === "custom")  return (node.customUnit ?? "~").slice(0, 3)
      return node.unit ?? "~"
    case "metric":
      if (node.unit === "custom") return (node.customUnit ?? "#").slice(0, 3)
      return node.unit ?? "#"
    case "task":
      switch (node.status) {
        case "complete":    return "✓"
        case "in_progress": return "▶"
        case "cancelled":   return "✕"
        default:            return "○"
      }
    default:
      return ""
  }
}

// ── Custom node component ─────────────────────────────────────────────

function LifeNode({ data }: NodeProps) {
  const { node, isSelected, onSelect, onAddChildren } = data as LifeNodeData
  const [hovered, setHovered] = useState(false)
  const score = Math.round(node.computedHealthScore)
  const color = healthColor(score)
  const tColor = trajectoryColor(node.computedTrajectory)
  const sym = trajectorySymbol(node.computedTrajectory)
  const hasKindBadge = node.kind !== "area" && node.kind !== "root"

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => onSelect(node.id)}
      style={{
        width: 200,
        background: isSelected ? "var(--color-card)" : "var(--color-surface)",
        border: `1px solid ${isSelected ? "var(--color-accent)" : "var(--color-line)"}`,
        padding: "8px 12px",
        cursor: "pointer",
        transition: "border-color 0.15s, background 0.15s, box-shadow 0.15s",
        boxShadow: hovered ? "0 4px 20px rgba(0,0,0,0.4)" : "0 0 0 rgba(0,0,0,0)",
        position: "relative",
      }}
    >
      <Handle
        type="target"
        position={Position.Top}
        style={{ opacity: 0, width: 6, height: 6, border: "none" }}
        isConnectable={false}
      />

      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
        <div style={{ width: 6, height: 6, borderRadius: "50%", background: color, flexShrink: 0 }} />
        <span
          style={{
            fontSize: 11.5,
            fontWeight: 600,
            color: "var(--color-fg)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            flex: 1,
            fontFamily: "var(--font-sans)",
          }}
        >
          {node.name}
        </span>
        <span style={{ fontSize: 11, color: tColor, flexShrink: 0 }}>{sym}</span>
      </div>

      <div style={{ height: 2, background: "rgba(255,255,255,0.07)", marginBottom: 6, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${score}%`, background: color, transition: "width 0.3s" }} />
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 13, fontFamily: "var(--font-mono)", fontWeight: 700, color }}>
          {score}
        </span>
        {node.childIds.length > 0 && (
          <span style={{ fontSize: 9, color: "var(--color-subtle)" }}>
            {node.childIds.length} {node.kind === "metric" ? "activities" : "nodes"}
          </span>
        )}
        {hasKindBadge && (
          <span
            style={{
              fontSize: 9,
              fontFamily: "var(--font-mono)",
              color: "var(--color-accent)",
              border: "1px solid var(--color-line)",
              padding: "1px 4px",
              letterSpacing: "0.02em",
            }}
          >
            {kindBadge(node)}
          </span>
        )}
      </div>

      <Handle
        type="source"
        position={Position.Bottom}
        style={{ opacity: 0, width: 6, height: 6, border: "none" }}
        isConnectable={false}
      />

      {/* Ghost child node — appears below on hover */}
      {onAddChildren && hovered && (
        <div
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onClick={(e) => {
            e.stopPropagation()
            onAddChildren(node.id, { x: e.clientX, y: e.clientY })
          }}
          style={{
            position: "absolute",
            bottom: -74,
            left: "50%",
            transform: "translateX(-50%)",
            width: 164,
            height: 74,
            cursor: "pointer",
            zIndex: 10,
          }}
        >
          {/* Animated inner wrapper — translateX stays on parent, slide-up goes here */}
          <div style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            animation: "ghostFadeIn 0.14s ease-out",
          }}>
            {/* Dotted connector */}
            <div style={{
              width: 2,
              height: 26,
              flexShrink: 0,
              background: "repeating-linear-gradient(to bottom, var(--color-accent) 0, var(--color-accent) 4px, transparent 4px, transparent 8px)",
              opacity: 0.65,
            }} />
            {/* Ghost node */}
            <div className="ghost-node" style={{
              width: 164,
              height: 48,
              border: "1px dashed var(--color-accent)",
              background: "var(--color-canvas)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}>
              <Plus size={14} style={{ color: "var(--color-accent)" }} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const nodeTypes = { lifeNode: LifeNode }


// ── FlowCanvas component ──────────────────────────────────────────────

interface FlowCanvasProps {
  nodes: EnrichedNode[]
  selectedId: string | null
  filteredId: string | null
  onSelect: (id: string) => void
  onAddChildren?: (nodeId: string, pos: { x: number; y: number }) => void
  onCanvasPrompt?: (pos: { x: number; y: number }) => void
}

export function FlowCanvas({ nodes, selectedId, filteredId, onSelect, onAddChildren, onCanvasPrompt }: FlowCanvasProps) {
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState([] as RFNode[])
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState([] as RFEdge[])
  const rfInstanceRef = useRef<ReactFlowInstance | null>(null)
  const prevVisibleKeyRef = useRef<string>("")
  const dragStartPos = useRef<Record<string, { x: number; y: number }>>({})

  const nodesById = useMemo(
    () => Object.fromEntries(nodes.map((n) => [n.id, n])),
    [nodes]
  )

  useEffect(() => {
    const visible = filterVisible(nodes, nodesById, filteredId)
    const visibleKey = visible.map((n) => n.id).sort().join(",")
    const { rfNodes: rawNodes, rfEdges: freshEdges } = buildRFElements(visible, selectedId, onSelect)
    const fresh = onAddChildren
      ? rawNodes.map((n) => ({ ...n, data: { ...n.data, onAddChildren } }))
      : rawNodes

    setRfEdges(freshEdges as RFEdge[])

    if (visibleKey !== prevVisibleKeyRef.current) {
      // Visible set changed: re-layout and fit
      prevVisibleKeyRef.current = visibleKey
      setRfNodes(applyDagreLayout(fresh, freshEdges) as RFNode[])
      const t = setTimeout(() => rfInstanceRef.current?.fitView({ padding: 0.15, duration: 300 }), 50)
      return () => clearTimeout(t)
    } else {
      // Data-only update: preserve current positions, just update node data
      setRfNodes((prev) => {
        const freshById = Object.fromEntries(fresh.map((n) => [n.id, n]))
        return prev.map((n) => {
          const f = freshById[n.id]
          return f ? { ...n, data: f.data } : n
        })
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, selectedId, onAddChildren])

  const onNodeDragStart = useCallback((_event: React.MouseEvent, node: RFNode) => {
    const descIds = getDescendantIds(node.id, rfNodes.map((n) => ({
      id: n.id,
      childIds: (n.data as LifeNodeData).node?.childIds ?? [],
    })))
    dragStartPos.current = {}
    for (const n of rfNodes) {
      if (n.id === node.id || descIds.has(n.id)) {
        dragStartPos.current[n.id] = { ...n.position }
      }
    }
  }, [rfNodes])

  const onNodeDrag = useCallback((_event: React.MouseEvent, node: RFNode) => {
    const origin = dragStartPos.current[node.id]
    if (!origin) return
    const dx = node.position.x - origin.x
    const dy = node.position.y - origin.y
    setRfNodes((prev) =>
      prev.map((n) => {
        const start = dragStartPos.current[n.id]
        if (!start || n.id === node.id) return n
        return { ...n, position: { x: start.x + dx, y: start.y + dy } }
      })
    )
  }, [setRfNodes])

  const onNodeDragStop = useCallback((_event: React.MouseEvent, node: RFNode) => {
    if ((node.data as LifeNodeData).node?.kind === "root") return
    const origin = dragStartPos.current[node.id]
    const dx = origin ? node.position.x - origin.x : 0
    const dy = origin ? node.position.y - origin.y : 0

    // Persist the dragged node
    fetch(`/api/nodes/${node.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ posX: node.position.x, posY: node.position.y }),
    }).catch(() => {})

    // Persist all descendants that moved with it
    for (const [id, start] of Object.entries(dragStartPos.current)) {
      if (id === node.id) continue
      fetch(`/api/nodes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ posX: start.x + dx, posY: start.y + dy }),
      }).catch(() => {})
    }

    dragStartPos.current = {}
  }, [])

  return (
    <div style={{ width: "100%", height: "100%" }}>
      <style>{`
        @keyframes ghostFadeIn {
          from { opacity: 0; transform: translateY(-5px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>
      <ReactFlow
        nodes={rfNodes}
        edges={rfEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDragStart={onNodeDragStart}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={onNodeDragStop}
        onNodeClick={(_e, node) => onSelect(node.id)}
        onPaneClick={(e) => onCanvasPrompt?.({ x: e.clientX, y: e.clientY })}
        onInit={(instance) => { rfInstanceRef.current = instance }}
        nodeTypes={nodeTypes}
        minZoom={0.15}
        maxZoom={2.5}
        proOptions={{ hideAttribution: true }}
        style={{ background: "var(--color-canvas)" }}
        deleteKeyCode={null}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.5} color="rgba(255,255,255,0.12)" />
        <Controls />
      </ReactFlow>
    </div>
  )
}
