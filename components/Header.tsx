"use client"

import { AlertTriangle, Plus } from "lucide-react"
import { healthColor } from "@/lib/ui"
import type { GraphSummary } from "@/lib/types"

interface HeaderProps {
  summary: GraphSummary | null
  onAddNode?: () => void
}

export function Header({ summary, onAddNode }: HeaderProps) {
  const health = summary ? Math.round(summary.overallHealth) : 0
  const criticalCount = summary?.criticalPath.length ?? 0
  const totalNodes = summary?.totalNodes ?? 0
  const color = healthColor(health)

  return (
    <header
      style={{
        height: 48,
        display: "flex",
        alignItems: "center",
        gap: 16,
        padding: "0 16px",
        backgroundColor: "var(--color-surface)",
        borderBottom: "1px solid var(--color-line)",
        flexShrink: 0,
      }}
    >
      {/* Logo */}
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <svg width="24" height="24" viewBox="0 0 1882 1883" fill="none" style={{ flexShrink: 0 }}>
          <path d="M1881 1833H1831.46H940.729C448.793 1833 50 1433.86 50 941.5C50 449.138 448.793 50 940.729 50C1432.67 50 1831.46 449.138 1831.46 941.5V1100" stroke="#00C0E8" strokeWidth="100"/>
          <path d="M1881 1634H1616.66H923.831C541.191 1634 231 1323.96 231 941.5C231 559.043 541.191 249 923.831 249C1306.47 249 1616.66 559.043 1616.66 941.5V1098" stroke="#34C759" strokeWidth="100"/>
          <path d="M1881 1436H1416.75H922.375C649.339 1436 428 1214.6 428 941.5C428 668.395 649.339 447 922.375 447C1195.41 447 1416.75 668.395 1416.75 941.5V1094" stroke="#FFCC00" strokeWidth="100"/>
          <path d="M1881.5 1238H1225.54H929.144C765.45 1238 632.75 1105.25 632.75 941.5C632.75 777.748 765.45 645 929.144 645C1092.84 645 1225.54 777.748 1225.54 941.5V1088" stroke="#FF383C" strokeWidth="100"/>
        </svg>
        <span style={{ fontWeight: 900, fontSize: 16, color: "var(--color-fg)", letterSpacing: "-0.02em" }}>
          Rollup
        </span>
      </div>

      <div style={{ width: 1, height: 16, background: "var(--color-line)" }} />

      {/* Overall health */}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 11, color: "var(--color-muted)" }}>Health</span>
        <span
          style={{
            fontSize: 13,
            fontFamily: "var(--font-mono)",
            fontWeight: 700,
            color,
          }}
        >
          {health}
        </span>
        <div
          style={{
            width: 80,
            height: 4,
            background: "var(--color-card)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${health}%`,
              height: "100%",
              background: color,
              transition: "width 0.5s",
            }}
          />
        </div>
      </div>

      <div style={{ width: 1, height: 16, background: "var(--color-line)" }} />

      {/* Stats */}
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span style={{ fontSize: 11, color: "var(--color-muted)" }}>{totalNodes} nodes</span>
        {criticalCount > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <AlertTriangle size={11} style={{ color: "var(--color-warn)" }} />
            <span style={{ fontSize: 11, fontWeight: 600, color: "var(--color-warn)" }}>
              {criticalCount} critical
            </span>
          </div>
        )}
      </div>

      <div style={{ flex: 1 }} />

      {/* Add node */}
      {onAddNode && (
        <button
          onClick={onAddNode}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 4,
            padding: "5px 12px",
            background: "var(--color-card)",
            border: "1px solid var(--color-go)",
            color: "var(--color-go)",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
            fontFamily: "var(--font-sans)",
          }}
        >
          <Plus size={12} />
          Add node
        </button>
      )}
    </header>
  )
}
