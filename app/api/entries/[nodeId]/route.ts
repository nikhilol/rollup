import { NextResponse } from "next/server"
import { getEntriesForNode } from "@/lib/db/queries"

type Params = { params: Promise<{ nodeId: string }> }

export async function GET(_req: Request, { params }: Params) {
  const { nodeId } = await params
  const result = getEntriesForNode(nodeId)
  return NextResponse.json(result)
}
