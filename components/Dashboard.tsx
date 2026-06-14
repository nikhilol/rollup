"use client"

import { useState, useCallback, useMemo } from "react"
import { Header } from "@/components/Header"
import { TreeSidebar } from "@/components/TreeSidebar"
import { FlowCanvas } from "@/components/FlowCanvas"
import { RightPanel } from "@/components/RightPanel"
import { NodeEditForm } from "@/components/NodeEditForm"
import { AiPromptPopup } from "@/components/AiPromptPopup"
import type { EnrichedNode, GraphSummary } from "@/lib/types"

interface DashboardProps {
  initialNodes: EnrichedNode[]
  initialSummary: GraphSummary
}

export function Dashboard({ initialNodes, initialSummary }: DashboardProps) {
  const [nodes, setNodes] = useState<EnrichedNode[]>(initialNodes)
  const [summary, setSummary] = useState<GraphSummary>(initialSummary)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // filteredId drives canvas scope (set by sidebar clicks only)
  const [filteredId, setFilteredId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [aiPrompt, setAiPrompt] = useState<{
    parentId: string | null
    parentName: string | null
    pos: { x: number; y: number }
  } | null>(null)

  const nodesById = useMemo(
    () => Object.fromEntries(nodes.map((n) => [n.id, n])),
    [nodes]
  )
  const roots = useMemo(() => nodes.filter((n) => !n.parentId), [nodes])
  const criticalIds = useMemo(
    () => new Set(summary.criticalPath.map((n) => n.id)),
    [summary]
  )

  // Compute which node IDs are visible given the current filteredId
  const visibleNodeIds = useMemo((): Set<string> | null => {
    if (!filteredId) return null
    const ids = new Set<string>()
    ids.add(filteredId)
    let cur = nodesById[filteredId]
    while (cur?.parentId) {
      ids.add(cur.parentId)
      cur = nodesById[cur.parentId]
    }
    const queue = [...(nodesById[filteredId]?.childIds ?? [])]
    while (queue.length > 0) {
      const id = queue.shift()!
      if (nodesById[id] && !ids.has(id)) {
        ids.add(id)
        queue.push(...nodesById[id].childIds)
      }
    }
    return ids
  }, [filteredId, nodesById])

  const selectedNode = selectedId ? nodesById[selectedId] : null

  async function refreshData() {
    try {
      const [nodesRes, summaryRes] = await Promise.all([
        fetch("/api/nodes").then((r) => r.json()),
        fetch("/api/graph/summary").then((r) => r.json()),
      ])
      setNodes(nodesRes)
      setSummary(summaryRes)
    } catch {
      // silently fail — stale data is fine
    }
  }

  // Canvas click: select for right panel only, don't change canvas scope
  const handleCanvasSelect = useCallback((id: string) => {
    setSelectedId(id)
    setCreating(false)
  }, [])

  // Sidebar click: select for right panel AND filter canvas scope
  const handleSidebarSelect = useCallback((id: string) => {
    setSelectedId(id)
    setFilteredId(id)
    setCreating(false)
  }, [])

  // Navigate from right panel (breadcrumb / child cards): select only
  const handleNavigate = useCallback((id: string) => {
    setSelectedId(id)
  }, [])

  function handleAddNode() {
    setSelectedId(null)
    setCreating(true)
  }

  const handleAddChildren = useCallback((nodeId: string, pos: { x: number; y: number }) => {
    const parent = nodesById[nodeId]
    if (parent?.kind === "root") {
      setAiPrompt({ parentId: null, parentName: null, pos })
    } else {
      setAiPrompt({ parentId: nodeId, parentName: parent?.name ?? null, pos })
    }
  }, [nodesById])

  const handleCanvasPrompt = useCallback((pos: { x: number; y: number }) => {
    if (aiPrompt) return
    setAiPrompt({ parentId: null, parentName: null, pos })
  }, [aiPrompt])

  function handleCreateSave() {
    setCreating(false)
    refreshData()
  }

  function handleDeselect() {
    setSelectedId(null)
    setFilteredId(null)
    setCreating(false)
  }

  async function handleBreakdown(parentId: string, breakdownNodes: import("@/app/api/ai/breakdown/route").BreakdownNode[]) {
    for (const bn of breakdownNodes) {
      await fetch("/api/nodes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: bn.name,
          description: bn.description,
          kind: bn.kind,
          parentId,
          weight: 3,
          ...(bn.unit ? { unit: bn.unit } : {}),
          ...(bn.targetFrequency ? { targetFrequency: bn.targetFrequency } : {}),
          ...(bn.frequencyPeriod ? { frequencyPeriod: bn.frequencyPeriod } : {}),
        }),
      })
    }
    await refreshData()
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100dvh", overflow: "hidden" }}>
      <Header summary={summary} onAddNode={handleAddNode} />

      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        {/* Left: tree (240px) */}
        <TreeSidebar
          roots={roots}
          nodesById={nodesById}
          selectedId={selectedId}
          visibleNodeIds={visibleNodeIds}
          criticalIds={criticalIds}
          onSelect={handleSidebarSelect}
        />

        {/* Center: React Flow canvas */}
        <main style={{ flex: 1, overflow: "hidden", position: "relative" }}>
          <FlowCanvas
            nodes={nodes}
            selectedId={selectedId}
            filteredId={filteredId}
            onSelect={handleCanvasSelect}
            onAddChildren={handleAddChildren}
            onCanvasPrompt={handleCanvasPrompt}
          />
          {aiPrompt && (
            <>
              <div
                style={{ position: "fixed", inset: 0, zIndex: 999 }}
                onClick={() => setAiPrompt(null)}
              />
              <AiPromptPopup
                parentId={aiPrompt.parentId}
                parentName={aiPrompt.parentName}
                nodes={nodes}
                position={aiPrompt.pos}
                onClose={() => setAiPrompt(null)}
                onApplied={refreshData}
              />
            </>
          )}
        </main>

        {/* Right: detail / edit / create panel (360px) */}
        {selectedNode ? (
          <RightPanel
            node={selectedNode}
            allNodes={nodes}
            nodesById={nodesById}
            onNavigate={handleNavigate}
            onRefresh={refreshData}
            onDeselect={handleDeselect}
            onBreakdown={handleBreakdown}
          />
        ) : creating ? (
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
            <div
              style={{
                padding: "12px 20px",
                borderBottom: "1px solid var(--color-line)",
                fontSize: 13,
                fontWeight: 700,
                color: "var(--color-fg)",
              }}
            >
              New node
            </div>
            <div style={{ flex: 1, overflowY: "auto" }}>
              <NodeEditForm
                allNodes={nodes}
                onSave={handleCreateSave}
                onCancel={handleDeselect}
              />
            </div>
          </aside>
        ) : (
          <aside
            style={{
              width: 360,
              borderLeft: "1px solid var(--color-line)",
              background: "var(--color-surface)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <div style={{ textAlign: "center", padding: 24 }}>
              <p style={{ color: "var(--color-muted)", fontSize: 13, marginBottom: 8 }}>
                Select a node to inspect
              </p>
              <p style={{ color: "var(--color-subtle)", fontSize: 11 }}>
                Click any node in the graph or tree
              </p>
            </div>
          </aside>
        )}
      </div>
      {/* ZX Spectron colour motif */}
      <div style={{ position: "fixed", bottom: 8, left: 0, width: 256, zIndex: 10, pointerEvents: "none", display: "flex", flexDirection: "column", gap: 2 }}>
        {([["#FF383C", 132], ["#FFCC00", 152], ["#34C759", 172], ["#00C0E8", 192]] as const).map(([c, w]) => (
          <div key={c} style={{ height: 3, width: w, background: c, borderRadius: "0 999px 999px 0" }} />
        ))}
      </div>
    </div>
  )
}
