import { db } from "@/lib/db/client"
import { nodes as nodesTable } from "@/lib/db/schema"
import { buildNodeStore } from "@/lib/db/queries"
import { computeGraphSummary, enrichNode, injectLifeNode } from "@/lib/graph"
import { Dashboard } from "@/components/Dashboard"

export default async function Home() {
  const rows = db.select().from(nodesTable).all()
  const store = injectLifeNode(buildNodeStore(rows))
  const enrichedNodes = Object.values(store.nodes).map((n) => enrichNode(n, store))
  const summary = computeGraphSummary(store)

  return <Dashboard initialNodes={enrichedNodes} initialSummary={summary} />
}
