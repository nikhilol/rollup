import { NextResponse } from "next/server"
import { updateChatRecord } from "@/lib/db/queries"

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const body = await request.json().catch(() => null)
  if (!body) return NextResponse.json({ error: "invalid body" }, { status: 400 })

  const { title, messages } = body
  const updated = updateChatRecord(id, {
    ...(title !== undefined ? { title } : {}),
    ...(messages !== undefined ? { messages } : {}),
    updatedAt: new Date().toISOString(),
  })

  if (!updated) return NextResponse.json({ error: "not found" }, { status: 404 })
  return NextResponse.json(updated)
}
