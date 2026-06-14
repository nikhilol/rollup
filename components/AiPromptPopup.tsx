"use client"

import { useState, useRef, useEffect, KeyboardEvent } from "react"
import { X, Send, Sparkles, Plus, RefreshCw, FileText, Trash2, Check, Loader, Bot, ChevronDown } from "lucide-react"
import type { AiOperation, AiChatResponse, EnrichedNode, ChatMessage, Chat } from "@/lib/types"

interface AiPromptPopupProps {
  parentId: string | null
  parentName: string | null
  nodes: EnrichedNode[]
  position: { x: number; y: number }
  onClose: () => void
  onApplied: () => void
}

function opLabel(op: AiOperation, nodes: EnrichedNode[]): string {
  const findName = (id?: string, name?: string) => {
    if (name) return name
    if (id) return nodes.find((n) => n.id === id)?.name ?? id
    return "unknown"
  }
  switch (op.op) {
    case "create_node":
      return `Create "${op.name}"${op.parentId || op.parentName ? ` under "${op.parentName ?? nodes.find((n) => n.id === op.parentId)?.name}"` : ""}`
    case "update_node":  return `Update "${findName(op.nodeId, op.nodeName)}"`
    case "log_entry":    return `Log ${op.value} for "${findName(op.nodeId, op.nodeName)}"`
    case "delete_node":  return `Delete "${findName(op.nodeId, op.nodeName)}"`
    default:             return "Unknown"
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

function opIcon(op: AiOperation) {
  switch (op.op) {
    case "create_node": return <Plus size={10} />
    case "update_node": return <RefreshCw size={10} />
    case "log_entry":   return <FileText size={10} />
    case "delete_node": return <Trash2 size={10} />
    default:            return null
  }
}

function relativeTime(isoStr: string): string {
  const diff = Date.now() - new Date(isoStr).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1) return "now"
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h`
  return `${Math.floor(h / 24)}d`
}

export function AiPromptPopup({
  parentId,
  parentName,
  nodes,
  position,
  onClose,
  onApplied,
}: AiPromptPopupProps) {
  const popupWidth = 360
  const initX = Math.min(Math.max(position.x - popupWidth / 2, 12), window.innerWidth - popupWidth - 12)
  const initY = Math.min(position.y + 12, window.innerHeight - 120)

  const [pos, setPos] = useState({ x: initX, y: initY })
  const [chatList, setChatList] = useState<Chat[]>([])
  const [currentChatId, setCurrentChatId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(false)
  const [showSelector, setShowSelector] = useState(false)

  const inputRef = useRef<HTMLTextAreaElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const dragStart = useRef({ mouseX: 0, mouseY: 0, posX: 0, posY: 0 })

  useEffect(() => { inputRef.current?.focus() }, [])

  useEffect(() => {
    fetch("/api/chats")
      .then((r) => r.ok ? r.json() : [])
      .then((list: Chat[]) => setChatList(list))
      .catch(() => {})
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages, loading])

  function handleTitleMouseDown(e: React.MouseEvent) {
    if (e.button !== 0) return
    dragging.current = true
    dragStart.current = { mouseX: e.clientX, mouseY: e.clientY, posX: pos.x, posY: pos.y }

    function onMouseMove(ev: MouseEvent) {
      if (!dragging.current) return
      const newX = Math.max(0, Math.min(window.innerWidth - popupWidth, dragStart.current.posX + ev.clientX - dragStart.current.mouseX))
      const newY = Math.max(0, Math.min(window.innerHeight - 48, dragStart.current.posY + ev.clientY - dragStart.current.mouseY))
      setPos({ x: newX, y: newY })
    }

    function onMouseUp() {
      dragging.current = false
      window.removeEventListener("mousemove", onMouseMove)
      window.removeEventListener("mouseup", onMouseUp)
    }

    window.addEventListener("mousemove", onMouseMove)
    window.addEventListener("mouseup", onMouseUp)
    e.preventDefault()
  }

  async function persistMessages(msgs: ChatMessage[], chatId: string) {
    await fetch(`/api/chats/${chatId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: msgs }),
    })
    const now = new Date().toISOString()
    setChatList((prev) =>
      prev.map((c) => c.id === chatId ? { ...c, messages: msgs, updatedAt: now } : c)
    )
  }

  async function send() {
    const text = input.trim()
    if (!text || loading) return

    const isFirst = messages.length === 0
    const contextSuffix =
      isFirst && parentId && parentName
        ? `\n\n(Context: add these as children of "${parentName}" with id ${parentId}.)`
        : ""

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
    }
    const updated = [...messages, userMsg]
    setMessages(updated)
    setInput("")
    setLoading(true)

    let chatId = currentChatId

    if (isFirst) {
      const title = text.slice(0, 42) + (text.length > 42 ? "…" : "")
      const now = new Date().toISOString()
      try {
        const res = await fetch("/api/chats", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, parentId, parentName, messages: updated }),
        })
        if (res.ok) {
          const newChat: Chat = await res.json()
          chatId = newChat.id
          setCurrentChatId(chatId)
          setChatList((prev) => [newChat, ...prev])
        }
      } catch {
        // non-fatal — chat just won't be persisted
      }
    } else if (chatId) {
      await persistMessages(updated, chatId).catch(() => {})
    }

    try {
      const history = updated.slice(-10, -1).map((m) => ({
        role: m.role,
        content: m.content,
      }))

      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text + contextSuffix, history }),
      })
      if (!res.ok) throw new Error()
      const data: AiChatResponse = await res.json()

      const aiMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: data.message,
        operations: data.operations?.length ? data.operations : undefined,
        opsState: data.operations?.length ? "pending" : undefined,
      }
      const withAI = [...updated, aiMsg]
      setMessages(withAI)

      if (chatId) {
        await persistMessages(withAI, chatId).catch(() => {})
      }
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
    const createdNameToId: Record<string, string> = {}

    const resolveId = (nodeId?: string, nodeName?: string): string | undefined => {
      if (nodeId) return nodeId
      if (nodeName) {
        const lower = nodeName.toLowerCase()
        if (createdNameToId[lower]) return createdNameToId[lower]
        return nodes.find((n) => n.name.toLowerCase() === lower)?.id
      }
    }

    for (const op of ops) {
      if (op.op === "create_node") {
        let pid = op.parentId
        if (!pid && op.parentName) pid = resolveId(undefined, op.parentName)
        const res = await fetch("/api/nodes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: op.name, kind: op.kind ?? "habit", parentId: pid,
            description: op.description, unit: op.unit, customUnit: op.customUnit,
            targetValue: op.targetValue, startValue: op.startValue,
            status: op.status, completion: op.completion,
            deadline: op.deadline, currentState: op.currentState, targetState: op.targetState,
            tags: op.tags, trajectory: op.trajectory ?? "unknown",
            targetFrequency: op.targetFrequency, frequencyPeriod: op.frequencyPeriod,
            weight: op.weight, resourceConsumption: op.resourceConsumption,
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

    const updatedMsgs = messages.map((m) =>
      m.id === msgId ? { ...m, opsState: "applied" as const } : m
    )
    setMessages(updatedMsgs)
    if (currentChatId) await persistMessages(updatedMsgs, currentChatId).catch(() => {})
    onApplied()
  }

  async function skipOps(msgId: string) {
    const updatedMsgs = messages.map((m) =>
      m.id === msgId ? { ...m, opsState: "skipped" as const } : m
    )
    setMessages(updatedMsgs)
    if (currentChatId) await persistMessages(updatedMsgs, currentChatId).catch(() => {})
  }

  function selectChat(chat: Chat) {
    setCurrentChatId(chat.id)
    setMessages(chat.messages)
    setInput("")
    setShowSelector(false)
  }

  function newChat() {
    setCurrentChatId(null)
    setMessages([])
    setInput("")
    setShowSelector(false)
    setTimeout(() => inputRef.current?.focus(), 0)
  }

  function handleKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send() }
    if (e.key === "Escape") {
      if (showSelector) setShowSelector(false)
      else onClose()
    }
  }

  const currentChat = currentChatId ? chatList.find((c) => c.id === currentChatId) : null
  const headerLabel = currentChat?.title ?? (parentName ? `under "${parentName}"` : "New chat")
  const hasMessages = messages.length > 0

  const placeholder = !hasMessages
    ? parentName
      ? `e.g. "add daily pushups and track reps"`
      : `e.g. "track chess with daily puzzles and elo rating"`
    : "Continue the conversation…"

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        position: "fixed",
        left: pos.x,
        top: pos.y,
        width: popupWidth,
        maxHeight: "70vh",
        display: "flex",
        flexDirection: "column",
        background: "var(--color-surface)",
        border: "1px solid var(--color-line)",
        boxShadow: "0 8px 32px rgba(0,0,0,0.55)",
        zIndex: 1000,
        animation: "popupIn 0.16s ease-out",
      }}
    >
      {/* Draggable title bar */}
      <div
        onMouseDown={handleTitleMouseDown}
        style={{
          padding: "8px 10px",
          borderBottom: "1px solid var(--color-line)",
          display: "flex",
          alignItems: "center",
          gap: 6,
          cursor: "grab",
          userSelect: "none",
          flexShrink: 0,
          position: "relative",
        }}
      >
        <Sparkles size={11} style={{ color: "var(--color-accent)", flexShrink: 0, pointerEvents: "none" }} />

        {/* Chat selector trigger */}
        <button
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => setShowSelector((v) => !v)}
          title="Switch chat"
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            gap: 4,
            background: "none",
            border: "none",
            cursor: "pointer",
            padding: 0,
            textAlign: "left",
            minWidth: 0,
          }}
        >
          <span style={{
            fontSize: 11,
            color: "var(--color-muted)",
            fontFamily: "var(--font-sans)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}>
            {headerLabel}
          </span>
          <ChevronDown
            size={11}
            style={{
              color: "var(--color-subtle)",
              flexShrink: 0,
              transform: showSelector ? "rotate(180deg)" : "none",
              transition: "transform 0.15s",
            }}
          />
        </button>

        <button
          onMouseDown={(e) => e.stopPropagation()}
          onClick={onClose}
          style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-subtle)", padding: 2, display: "flex", flexShrink: 0 }}
        >
          <X size={12} />
        </button>

        {/* Chat selector dropdown */}
        {showSelector && (
          <div style={{
            position: "absolute",
            top: "100%",
            left: 0,
            right: 0,
            background: "var(--color-surface)",
            border: "1px solid var(--color-line)",
            borderTop: "none",
            zIndex: 1001,
            maxHeight: 220,
            overflowY: "auto",
          }}>
            <button
              onClick={newChat}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                gap: 7,
                padding: "8px 12px",
                background: "none",
                border: "none",
                borderBottom: chatList.length > 0 ? "1px solid var(--color-line)" : "none",
                cursor: "pointer",
                fontSize: 11,
                color: "var(--color-accent)",
                fontFamily: "var(--font-sans)",
                textAlign: "left",
              }}
            >
              <Plus size={11} />
              New chat
            </button>

            {chatList.map((chat) => (
              <button
                key={chat.id}
                onClick={() => selectChat(chat)}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: 0,
                  padding: "7px 12px",
                  background: chat.id === currentChatId ? "var(--color-card)" : "none",
                  border: "none",
                  borderBottom: "1px solid var(--color-line)",
                  cursor: "pointer",
                  textAlign: "left",
                  fontFamily: "var(--font-sans)",
                }}
              >
                <span style={{
                  flex: 1,
                  fontSize: 11,
                  color: chat.id === currentChatId ? "var(--color-fg)" : "var(--color-muted)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}>
                  {chat.title}
                </span>
                <span style={{ fontSize: 10, color: "var(--color-subtle)", flexShrink: 0, marginLeft: 8 }}>
                  {relativeTime(chat.updatedAt)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Chat history */}
      {hasMessages && (
        <div style={{ flex: 1, overflowY: "auto", padding: "12px 12px 8px", minHeight: 0 }}>
          {messages.map((msg) => (
            <div key={msg.id} style={{ marginBottom: 12 }}>
              <div style={{
                display: "flex",
                gap: 6,
                flexDirection: msg.role === "user" ? "row-reverse" : "row",
                alignItems: "flex-start",
              }}>
                {msg.role === "assistant" && (
                  <div style={{
                    width: 20, height: 20, borderRadius: "50%",
                    background: "var(--color-card)", border: "1px solid var(--color-line)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    flexShrink: 0, marginTop: 1,
                  }}>
                    <Bot size={10} style={{ color: "var(--color-accent)" }} />
                  </div>
                )}
                <div style={{
                  maxWidth: "85%",
                  padding: "6px 10px",
                  background: msg.role === "user" ? "var(--color-accent)" : "var(--color-card)",
                  color: msg.role === "user" ? "var(--color-canvas)" : "var(--color-fg)",
                  fontSize: 12,
                  lineHeight: 1.5,
                  border: msg.role === "assistant" ? "1px solid var(--color-line)" : "none",
                }}>
                  {msg.content}
                </div>
              </div>

              {/* Operations card */}
              {msg.operations && msg.opsState && (
                <div style={{
                  marginTop: 6, marginLeft: 26,
                  border: "1px solid var(--color-line)",
                  background: "var(--color-card)",
                }}>
                  <div style={{
                    padding: "4px 8px", borderBottom: "1px solid var(--color-line)",
                    fontSize: 10, color: "var(--color-muted)",
                    display: "flex", alignItems: "center", gap: 5,
                  }}>
                    {msg.opsState === "applied" && <Check size={10} style={{ color: "var(--color-go)" }} />}
                    {msg.opsState === "skipped" && <X size={10} style={{ color: "var(--color-subtle)" }} />}
                    {msg.opsState === "pending" && <span style={{ color: "var(--color-accent)", fontSize: 8 }}>●</span>}
                    {msg.opsState === "applied"
                      ? "Applied"
                      : msg.opsState === "skipped"
                      ? "Skipped"
                      : `${msg.operations.length} change${msg.operations.length !== 1 ? "s" : ""}`}
                  </div>
                  <div style={{ padding: "4px 8px" }}>
                    {msg.operations.map((op, i) => (
                      <div key={i} style={{
                        display: "flex", alignItems: "center", gap: 5,
                        fontSize: 11, padding: "2px 0",
                        color: msg.opsState !== "pending" ? "var(--color-subtle)" : "var(--color-fg)",
                      }}>
                        <span style={{ color: opColor(op), flexShrink: 0 }}>{opIcon(op)}</span>
                        {opLabel(op, nodes)}
                      </div>
                    ))}
                  </div>
                  {msg.opsState === "pending" && (
                    <div style={{ padding: "6px 8px", borderTop: "1px solid var(--color-line)", display: "flex", gap: 6 }}>
                      <button
                        onClick={() => applyOps(msg.id, msg.operations!)}
                        style={{
                          padding: "3px 10px", background: "var(--color-card)",
                          border: "1px solid var(--color-go)", color: "var(--color-go)",
                          fontSize: 11, fontWeight: 600, cursor: "pointer", fontFamily: "var(--font-sans)",
                        }}
                      >
                        Apply
                      </button>
                      <button
                        onClick={() => skipOps(msg.id)}
                        style={{
                          padding: "3px 10px", background: "transparent",
                          border: "1px solid var(--color-line)", color: "var(--color-muted)",
                          fontSize: 11, cursor: "pointer", fontFamily: "var(--font-sans)",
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
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
              <div style={{
                width: 20, height: 20, borderRadius: "50%",
                background: "var(--color-card)", border: "1px solid var(--color-line)",
                display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
              }}>
                <Loader size={10} style={{ color: "var(--color-accent)", animation: "spin 1s linear infinite" }} />
              </div>
              <span style={{ fontSize: 11, color: "var(--color-muted)" }}>Thinking…</span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      )}

      {/* Input */}
      <div style={{
        padding: hasMessages ? "8px 10px" : "10px 12px",
        borderTop: hasMessages ? "1px solid var(--color-line)" : "none",
        display: "flex",
        gap: 8,
        alignItems: "flex-end",
        flexShrink: 0,
      }}>
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKey}
          placeholder={placeholder}
          disabled={loading}
          rows={2}
          style={{
            flex: 1, resize: "none",
            background: "var(--color-card)",
            border: "1px solid var(--color-line)",
            color: "var(--color-fg)",
            fontSize: 12,
            padding: "7px 9px",
            fontFamily: "var(--font-sans)",
            outline: "none",
            lineHeight: 1.55,
          }}
        />
        <button
          onClick={send}
          disabled={!input.trim() || loading}
          style={{
            width: 30, height: 30,
            display: "flex", alignItems: "center", justifyContent: "center",
            background: input.trim() && !loading ? "var(--color-accent)" : "var(--color-card)",
            border: "1px solid var(--color-line)",
            color: input.trim() && !loading ? "#fff" : "var(--color-muted)",
            cursor: input.trim() && !loading ? "pointer" : "default",
            flexShrink: 0,
            transition: "background 0.15s",
          }}
        >
          {loading
            ? <Loader size={12} style={{ animation: "spin 1s linear infinite" }} />
            : <Send size={12} />
          }
        </button>
      </div>

      <style>{`
        @keyframes popupIn {
          from { opacity: 0; transform: translateY(6px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  )
}
