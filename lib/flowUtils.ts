import dagre from "@dagrejs/dagre"
import type { EnrichedNode } from "@/lib/types"

// Minimal plain-object shapes so this module has no @xyflow/react runtime dependency
export type FlowNode = {
  id: string
  type?: string
  position: { x: number; y: number }
  data: Record<string, unknown>
  selected?: boolean
}

export type FlowEdge = {
  id: string
  source: string
  target: string
  [key: string]: unknown
}

export function filterVisible(
  nodes: EnrichedNode[],
  nodesById: Record<string, EnrichedNode>,
  selectedId: string | null
): EnrichedNode[] {
  if (!selectedId) return nodes

  const visibleIds = new Set<string>()
  visibleIds.add(selectedId)

  let cur = nodesById[selectedId]
  while (cur?.parentId) {
    visibleIds.add(cur.parentId)
    cur = nodesById[cur.parentId]
  }

  const queue = [...(nodesById[selectedId]?.childIds ?? [])]
  while (queue.length > 0) {
    const id = queue.shift()!
    if (nodesById[id] && !visibleIds.has(id)) {
      visibleIds.add(id)
      queue.push(...nodesById[id].childIds)
    }
  }

  return nodes.filter((n) => visibleIds.has(n.id))
}

export function buildRFElements(
  enrichedNodes: EnrichedNode[],
  selectedId: string | null,
  onSelect: (id: string) => void
): { rfNodes: FlowNode[]; rfEdges: FlowEdge[] } {
  const visibleIds = new Set(enrichedNodes.map((n) => n.id))

  const rfNodes: FlowNode[] = enrichedNodes.map((n) => ({
    id: n.id,
    type: "lifeNode",
    position: { x: n.posX ?? 0, y: n.posY ?? 0 },
    data: { node: n, isSelected: n.id === selectedId, onSelect },
    selected: n.id === selectedId,
  }))

  const hierarchyEdges: FlowEdge[] = enrichedNodes.flatMap((n) =>
    n.childIds
      .filter((childId) => visibleIds.has(childId))
      .map((childId) => ({
        id: `h-${n.id}-${childId}`,
        source: n.id,
        target: childId,
        type: "smoothstep",
        animated: true,
        className: "hierarchy-edge",
        style: { stroke: "var(--color-subtle)", strokeWidth: 1 },
      }))
  )

  const depEdges: FlowEdge[] = enrichedNodes.flatMap((n) =>
    n.dependencyIds
      .filter((depId) => visibleIds.has(depId))
      .map((depId) => ({
        id: `d-${n.id}-${depId}`,
        source: n.id,
        target: depId,
        type: "bezier",
        animated: false,
        style: { stroke: "var(--color-accent)", strokeWidth: 1.5, strokeDasharray: "5,4", opacity: 0.5 },
        label: "needs",
        labelStyle: { fontSize: 9, fill: "var(--color-muted)", fontFamily: "var(--font-mono)" },
        labelBgStyle: { fill: "var(--color-canvas)", fillOpacity: 0.85 },
        labelBgPadding: [3, 5],
        labelBgBorderRadius: 0,
      }))
  )

  return { rfNodes, rfEdges: [...hierarchyEdges, ...depEdges] }
}

export function getDescendantIds(
  nodeId: string,
  allNodes: Pick<EnrichedNode, "id" | "childIds">[]
): Set<string> {
  const ids = new Set<string>()
  const nodeMap = new Map(allNodes.map((n) => [n.id, n]))
  const queue = [...(nodeMap.get(nodeId)?.childIds ?? [])]
  while (queue.length > 0) {
    const id = queue.shift()!
    if (!ids.has(id)) {
      ids.add(id)
      const n = nodeMap.get(id)
      if (n) queue.push(...n.childIds)
    }
  }
  return ids
}

export function applyDagreLayout(rfNodes: FlowNode[], rfEdges: FlowEdge[]): FlowNode[] {
  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir: "TB", nodesep: 60, ranksep: 100 })
  g.setDefaultEdgeLabel(() => ({}))
  rfNodes.forEach((n) => g.setNode(n.id, { width: 200, height: 70 }))
  rfEdges
    .filter((e) => typeof e.id === "string" && e.id.startsWith("h-"))
    .forEach((e) => g.setEdge(e.source, e.target))
  dagre.layout(g)
  return rfNodes.map((n) => {
    const pos = g.node(n.id)
    return pos ? { ...n, position: { x: pos.x - 100, y: pos.y - 35 } } : n
  })
}
