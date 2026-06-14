import type { DbNode, DbEntry } from "@/lib/db/schema"

const DAY_MS = 86400000

export function periodStart(period: string): number {
  const d = new Date()
  if (period === "day")  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  if (period === "week") return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay()).getTime()
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime()
}

export function prevPeriodStart(period: string): number {
  const d = new Date()
  if (period === "day")  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1).getTime()
  if (period === "week") return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay() - 7).getTime()
  return new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime()
}

// How many complete periods to use for momentum, and the ms length of one period
function lookbackConfig(period: string): { periods: number; periodMs: number } {
  if (period === "week")  return { periods: 4, periodMs: 7 * DAY_MS }
  if (period === "month") return { periods: 6, periodMs: 30 * DAY_MS }
  return { periods: 30, periodMs: DAY_MS }
}

function countIn(entries: DbEntry[], node: DbNode, from: number, to: number): number {
  const slice = entries.filter(e => (e.timestamp as number) >= from && (e.timestamp as number) < to)
  return node.unit === "boolean" ? slice.filter(e => e.value === true).length : slice.length
}

// 80% momentum (rolling history of complete periods) + 20% current period progress
export function computeHabitMetrics(
  node: DbNode,
  entries: DbEntry[]
): { healthScore: number; trajectory: string } {
  if (!node.targetFrequency) return { healthScore: node.healthScore, trajectory: node.trajectory }

  const period    = node.frequencyPeriod ?? "day"
  const freq      = node.targetFrequency as number
  const curStart  = periodStart(period)
  const createdMs = new Date(node.createdAt).getTime()

  const { periods, periodMs } = lookbackConfig(period)

  // Current period: how far through the target are you right now?
  const curCount   = countIn(entries, node, curStart, Date.now() + 1)
  const currentPct = Math.min(curCount / freq, 1) * 100

  // Normalise creation date to midnight so partial first-days don't skew the window
  const cd = new Date(createdMs)
  const createdDay = new Date(cd.getFullYear(), cd.getMonth(), cd.getDate()).getTime()

  // Momentum: look back over the last N complete periods before the current one,
  // capped at the habit's creation date so new habits aren't penalised
  const lookbackStart   = Math.max(createdDay, curStart - periods * periodMs)
  const actualPeriods   = Math.round((curStart - lookbackStart) / periodMs)
  let momentum: number
  if (actualPeriods === 0) {
    // Brand-new habit — no history yet, treat as neutral
    momentum = 50
  } else {
    const historicalCount = countIn(entries, node, lookbackStart, curStart)
    momentum = Math.min(historicalCount / (freq * actualPeriods), 1) * 100
  }

  const healthScore = Math.round(0.8 * momentum + 0.2 * currentPct)

  // Trajectory: compare today's score against the same formula one period ago
  const prevCurStart      = curStart - periodMs
  const prevLookbackStart = Math.max(createdDay, prevCurStart - periods * periodMs)
  const prevActualPeriods = Math.round((prevCurStart - prevLookbackStart) / periodMs)

  let prevScore: number
  if (prevActualPeriods === 0) {
    prevScore = 50
  } else {
    const prevHistoricalCount = countIn(entries, node, prevLookbackStart, prevCurStart)
    const prevMomentum  = Math.min(prevHistoricalCount / (freq * prevActualPeriods), 1) * 100
    const prevCurCount  = countIn(entries, node, prevCurStart, curStart)
    const prevCurrentPct = Math.min(prevCurCount / freq, 1) * 100
    prevScore = Math.round(0.8 * prevMomentum + 0.2 * prevCurrentPct)
  }

  const diff       = healthScore - prevScore
  const trajectory = Math.abs(diff) < 15 ? "stagnating" : diff > 0 ? "improving" : "declining"

  return { healthScore, trajectory }
}
