import type { Trajectory } from "@/lib/types"

export function healthColor(score: number): string {
  if (score >= 67) return "#34C759"
  if (score >= 34) return "#FFCC00"
  return "#FF383C"
}

export function healthLabel(score: number): string {
  if (score >= 80) return "Excellent"
  if (score >= 67) return "Good"
  if (score >= 50) return "Fair"
  if (score >= 34) return "Poor"
  return "Critical"
}

export function trajectoryColor(t: Trajectory): string {
  switch (t) {
    case "improving":  return "#34C759"
    case "declining":  return "#FF383C"
    case "stagnating": return "#FFCC00"
    default:           return "#6e7681"
  }
}

export function trajectorySymbol(t: Trajectory): string {
  switch (t) {
    case "improving":  return "↑"
    case "declining":  return "↓"
    case "stagnating": return "→"
    default:           return "?"
  }
}

export function trajectoryLabel(t: Trajectory): string {
  switch (t) {
    case "improving":  return "Improving"
    case "declining":  return "Declining"
    case "stagnating": return "Stagnating"
    default:           return "Unknown"
  }
}
