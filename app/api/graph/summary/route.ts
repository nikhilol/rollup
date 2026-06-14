import { NextResponse } from "next/server"
import { getAllNodes, buildNodeStore } from "@/lib/db/queries"
import { computeGraphSummary } from "@/lib/graph"

export async function GET() {
  const rows = getAllNodes()
  const store = buildNodeStore(rows)
  return NextResponse.json(computeGraphSummary(store))
}
