"use client"

import { useState, useRef, useEffect, KeyboardEvent } from "react"
import { Send, Bot, Check, X, Loader, Plus, RefreshCw, FileText, Trash2 } from "lucide-react"
import type { AiOperation, AiChatResponse, EnrichedNode } from "@/lib/types"

interface ChatMsg {
  id: string
  role: "user" | "assistant"
  content: string
  operations?: AiOperation[]
  opsState?: "pending" | "applied" | "skipped"
}

interface AiChatProps {
  nodes: EnrichedNode[]
  onRefresh: () => void
}

function opLabel(op: AiOperation, nodes: EnrichedNode[]): string {
  const findName = (id?: string, name?: string) => {
    if (name) return name
    if (id) return nodes.find((n) => n.id === id)?.name ?? id
    return "unknown"
  }

  switch (op.op) {
    case "create_node":
      return `Create node "${op.name}"${op.parentId || op.parentName ? ` under "${op.parentName ?? nodes.find((n) => n.id === op.parentId)?.name}"` : ""}`
    case "update_node":
      return `Update "${findName(op.nodeId, op.nodeName)}"`
    case "log_entry": {
      const nodeName = findName(op.nodeId, op.nodeName)
      return `Log ${op.value} for "${nodeName}"${op.note ? ` — ${op.note}` : ""}`
    }
    case "delete_node":
      return `Delete "${findName(op.nodeId, op.nodeName)}"`
    default:
      return "Unknown operation"
  }
}

function opIcon(op: AiOperation) {
  switch (op.op) {
    case "create_node":   return <Plus size={11} />
    case "update_node":   return <RefreshCw size={11} />
    case "log_entry":     return <FileText size={11} />
    case "delete_node":   return <Trash2 size={11} />
    default:              return null
  }
}

function opColor(op: AiOperation): string {
  switch (op.op) {
    case "create_node": return "var(--color-go)"
    case "update_node": return "var(--color-accent)"
    case "log_entry":   return "var(--color-done)"
    case "delete_node": return "var(--color-stop)"
    default:            return "var(--color-muted)"
  }
}

export function AiChat({ nodes, onRefresh }: AiChatProps) {
  const [messages, setMessages] = useState<ChatMsg[]>([])
  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages, loading])

  async function sendMessage() {
    const text = input.trim()
    if (!text || loading) return

    const userMsg: ChatMsg = { id: crypto.randomUUID(), role: "user", content: text }
    const updated = [...messages, userMsg]
    setMessages(updated)
    setInput("")
    setLoading(true)

    try {
      // Build clean history (no graph state injection — server injects fresh graph each time)
      const history = updated.slice(-10, -1).map((m) => ({
        role: m.role,
        content: m.content,
      }))

      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, history }),
      })

      if (!res.ok) throw new Error("Request failed")
      const data: AiChatResponse = await res.json()

      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: data.message,
          operations: data.operations?.length ? data.operations : undefined,
          opsState: data.operations?.length ? "pending" : undefined,
        },
      ])
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: "assistant", content: "Something went wrong — please try again." },
      ])
    } finally {
      setLoading(false)
    }
  }

  async function applyOps(msgId: string, ops: AiOperation[]) {
    // Track name→id for nodes created earlier in this batch
    const createdNameToId: Record<string, string> = {}

    const resolveId = (nodeId?: string, nodeName?: string): string | undefined => {
      if (nodeId) return nodeId
      if (nodeName) {
        const lower = nodeName.toLowerCase()
        if (createdNameToId[lower]) return createdNameToId[lower]
        return nodes.find((n) => n.name.toLowerCase() === lower)?.id
      }
      return undefined
    }

    for (const op of ops) {
      if (op.op === "create_node") {
        let parentId = op.parentId
        if (!parentId && op.parentName) {
          parentId = resolveId(undefined, op.parentName)
        }
        const res = await fetch("/api/nodes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: op.name,
            kind: op.kind ?? "habit",
            parentId,
            description: op.description,
            weight: op.weight,
            unit: op.unit,
            customUnit: op.customUnit,
            targetFrequency: op.targetFrequency,
            frequencyPeriod: op.frequencyPeriod,
            startValue: op.startValue,
            targetValue: op.targetValue,
            status: op.status,
            completion: op.completion,
            deadline: op.deadline,
            currentState: op.currentState,
            targetState: op.targetState,
            tags: op.tags,
            trajectory: op.trajectory ?? "unknown",
            resourceConsumption: op.resourceConsumption,
          }),
        })
        if (res.ok) {
          const created = await res.json()
          createdNameToId[op.name.toLowerCase()] = created.id
        }
      } else if (op.op === "update_node") {
        const id = resolveId(op.nodeId, op.nodeName)
        if (!id) continue
        const { op: _, nodeId: __, nodeName: ___, ...fields } = op
        await fetch(`/api/nodes/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(fields),
        })
      } else if (op.op === "log_entry") {
        const id = resolveId(op.nodeId, op.nodeName) ?? createdNameToId[op.nodeName?.toLowerCase() ?? ""]
        if (!id) continue
        await fetch("/api/entries", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nodeId: id, value: op.value, note: op.note }),
        })
      } else if (op.op === "delete_node") {
        const id = resolveId(op.nodeId, op.nodeName)
        if (!id) continue
        await fetch(`/api/nodes/${id}`, { method: "DELETE" })
      }
    }

    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, opsState: "applied" } : m))
    )
    onRefresh()
  }

  function skipOps(msgId: string) {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, opsState: "skipped" } : m))
    )
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
      {/* Messages */}
      <div style={{ flex: 1, overflowY: "auto", padding: "16px 16px 8px" }}>
        {messages.length === 0 && (
          <div style={{ textAlign: "center", padding: "40px 16px" }}>
            <Bot size={24} style={{ color: "var(--color-accent)", margin: "0 auto 12px" }} />
            <p style={{ color: "var(--color-muted)", fontSize: 13, marginBottom: 4 }}>
              Describe what you want to track
            </p>
            <p style={{ color: "var(--color-subtle)", fontSize: 11 }}>
              e.g. "I want to track my chess practice and rating" or "I just hit 800 elo!"
            </p>
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id} style={{ marginBottom: 16 }}>
            {/* Bubble */}
            <div
              style={{
                display: "flex",
                gap: 8,
                flexDirection: msg.role === "user" ? "row-reverse" : "row",
                alignItems: "flex-start",
              }}
            >
              {msg.role === "assistant" && (
                <div
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: "50%",
                    background: "var(--color-card)",
                    border: "1px solid var(--color-line)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  <Bot size={12} style={{ color: "var(--color-accent)" }} />
                </div>
              )}
              <div
                style={{
                  maxWidth: "85%",
                  padding: "8px 12px",
                  background: msg.role === "user" ? "var(--color-accent)" : "var(--color-card)",
                  color: msg.role === "user" ? "#fff" : "var(--color-fg)",
                  fontSize: 13,
                  lineHeight: 1.5,
                  borderRadius: 2,
                  border: msg.role === "assistant" ? "1px solid var(--color-line)" : "none",
                }}
              >
                {msg.content}
              </div>
            </div>

            {/* Operations card */}
            {msg.operations && msg.opsState && (
              <div
                style={{
                  marginTop: 8,
                  marginLeft: 32,
                  border: "1px solid var(--color-line)",
                  background: "var(--color-surface)",
                  borderRadius: 2,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    padding: "6px 10px",
                    borderBottom: "1px solid var(--color-line)",
                    fontSize: 11,
                    color: "var(--color-muted)",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  {msg.opsState === "applied" && <Check size={11} style={{ color: "var(--color-go)" }} />}
                  {msg.opsState === "skipped" && <X size={11} style={{ color: "var(--color-subtle)" }} />}
                  {msg.opsState === "pending" && <span style={{ color: "var(--color-accent)" }}>●</span>}
                  {msg.opsState === "applied"
                    ? "Applied"
                    : msg.opsState === "skipped"
                    ? "Skipped"
                    : `${msg.operations.length} proposed change${msg.operations.length > 1 ? "s" : ""}`}
                </div>

                <div style={{ padding: "6px 10px" }}>
                  {msg.operations.map((op, i) => (
                    <div
                      key={i}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "3px 0",
                        fontSize: 12,
                        color: msg.opsState !== "pending" ? "var(--color-subtle)" : "var(--color-fg)",
                      }}
                    >
                      <span style={{ color: opColor(op), flexShrink: 0 }}>{opIcon(op)}</span>
                      {opLabel(op, nodes)}
                    </div>
                  ))}
                </div>

                {msg.opsState === "pending" && (
                  <div
                    style={{
                      padding: "8px 10px",
                      borderTop: "1px solid var(--color-line)",
                      display: "flex",
                      gap: 8,
                    }}
                  >
                    <button
                      onClick={() => applyOps(msg.id, msg.operations!)}
                      style={{
                        padding: "4px 12px",
                        background: "var(--color-card)",
                        border: "1px solid var(--color-go)",
                        color: "var(--color-go)",
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: "pointer",
                        fontFamily: "var(--font-sans)",
                        borderRadius: 2,
                      }}
                    >
                      Apply
                    </button>
                    <button
                      onClick={() => skipOps(msg.id)}
                      style={{
                        padding: "4px 12px",
                        background: "transparent",
                        border: "1px solid var(--color-line)",
                        color: "var(--color-muted)",
                        fontSize: 11,
                        cursor: "pointer",
                        fontFamily: "var(--font-sans)",
                        borderRadius: 2,
                      }}
                    >
                      Skip
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
            <div
              style={{
                width: 24,
                height: 24,
                borderRadius: "50%",
                background: "var(--color-card)",
                border: "1px solid var(--color-line)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Loader size={12} style={{ color: "var(--color-accent)", animation: "spin 1s linear infinite" }} />
            </div>
            <span style={{ fontSize: 12, color: "var(--color-muted)" }}>Thinking…</span>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div
        style={{
          padding: "12px 16px",
          borderTop: "1px solid var(--color-line)",
          display: "flex",
          gap: 8,
          alignItems: "flex-end",
        }}
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Tell me what you want to track or update…"
          disabled={loading}
          rows={2}
          style={{
            flex: 1,
            resize: "none",
            background: "var(--color-card)",
            border: "1px solid var(--color-line)",
            color: "var(--color-fg)",
            fontSize: 13,
            padding: "8px 10px",
            fontFamily: "var(--font-sans)",
            outline: "none",
            lineHeight: 1.5,
            borderRadius: 2,
          }}
        />
        <button
          onClick={sendMessage}
          disabled={!input.trim() || loading}
          style={{
            width: 34,
            height: 34,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: input.trim() && !loading ? "var(--color-accent)" : "var(--color-card)",
            border: "1px solid var(--color-line)",
            color: input.trim() && !loading ? "#fff" : "var(--color-muted)",
            cursor: input.trim() && !loading ? "pointer" : "default",
            flexShrink: 0,
            borderRadius: 2,
            transition: "background 0.15s",
          }}
        >
          <Send size={14} />
        </button>
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
