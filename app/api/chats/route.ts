import { NextResponse } from "next/server"
import { randomUUID } from "crypto"
import { getAllChats, createChatRecord } from "@/lib/db/queries"

export async function GET() {
  return NextResponse.json(getAllChats())
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  if (!body?.title) {
    return NextResponse.json({ error: "title required" }, { status: 400 })
  }

  const { title, parentId = null, parentName = null, messages = [] } = body
  const now = new Date().toISOString()

  const chat = createChatRecord({
    id: randomUUID(),
    title,
    parentId,
    parentName,
    messages,
    createdAt: now,
    updatedAt: now,
  })

  return NextResponse.json(chat, { status: 201 })
}
