import { NextResponse } from "next/server"
import { getAllNodes, buildNodeStore } from "@/lib/db/queries"
import { runAiChat } from "@/lib/ai"

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  if (!body?.message) {
    return NextResponse.json({ error: "message required" }, { status: 400 })
  }

  const { message, history = [] } = body as {
    message: string
    history: { role: "user" | "assistant"; content: string }[]
  }

  const rows = getAllNodes()
  const store = buildNodeStore(rows)
  const allNodes = Object.values(store.nodes)

  const parsed = await runAiChat(message, allNodes, history)
  return NextResponse.json(parsed)
}
