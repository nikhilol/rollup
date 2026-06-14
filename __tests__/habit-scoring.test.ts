/**
 * Habit scoring behaviour tests.
 *
 * Written from the user's perspective — what should the score look like
 * given a real-world pattern of doing (or not doing) a habit?
 *
 * Score formula: 80% momentum (rolling history) + 20% current period.
 * This means history counts for a lot but today still matters.
 */

import { vi, describe, it, expect, beforeEach, afterEach } from "vitest"
import { randomUUID } from "crypto"
import { computeHabitMetrics } from "@/lib/habit-metrics"
import type { DbNode, DbEntry } from "@/lib/db/schema"

// ── Time control ──────────────────────────────────────────────────────
// Fix "now" to noon on a Wednesday so period boundaries are predictable.
// Using noon ensures entries placed N * DAY_MS in the past always fall
// squarely inside the correct calendar day, regardless of timezone.

const DAY_MS = 86400000
const FAKE_NOW = new Date("2025-01-29T12:00:00Z").getTime() // Wednesday 29 Jan 2025, noon UTC

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(FAKE_NOW) })
afterEach(() => vi.useRealTimers())

// ── Helpers ───────────────────────────────────────────────────────────

function daysAgo(n: number): number {
  return Date.now() - n * DAY_MS
}

function dailyHabit(daysOld: number, overrides: Partial<DbNode> = {}): DbNode {
  const createdAt = new Date(daysAgo(daysOld)).toISOString()
  return {
    id: "h", name: "Push-ups", description: null,
    healthScore: 50, weight: 1, trajectory: "unknown",
    resourceConsumption: null, parentId: null,
    childIds: [], dependencyIds: [], dependentIds: [],
    tags: null, currentState: null, targetState: null,
    posX: 0, posY: 0, kind: "habit",
    unit: "boolean", customUnit: null,
    targetFrequency: 1, frequencyPeriod: "day",
    startValue: null, targetValue: null,
    status: null, completion: null, deadline: null,
    createdAt, updatedAt: createdAt,
    ...overrides,
  }
}

function weeklyHabit(daysOld: number, freq = 1): DbNode {
  return dailyHabit(daysOld, { frequencyPeriod: "week", targetFrequency: freq })
}

function done(daysBack: number): DbEntry {
  return { id: randomUUID(), nodeId: "h", value: true,  note: null, timestamp: daysAgo(daysBack) }
}

function notDone(daysBack: number): DbEntry {
  return { id: randomUUID(), nodeId: "h", value: false, note: null, timestamp: daysAgo(daysBack) }
}

// ── Brand new habit ────────────────────────────────────────────────────

describe("brand new daily habit (first day)", () => {
  it("starts at a neutral score when you haven't logged anything", () => {
    // No history → no penalty. Momentum defaults to 50, nothing logged today.
    const { healthScore } = computeHabitMetrics(dailyHabit(0), [])
    expect(healthScore).toBe(40) // 0.8 × 50 (neutral) + 0.2 × 0
  })

  it("gets a modest boost the moment you mark it done", () => {
    const { healthScore } = computeHabitMetrics(dailyHabit(0), [done(0)])
    expect(healthScore).toBe(60) // 0.8 × 50 + 0.2 × 100
  })

  it("a new habit done today scores higher than one left undone", () => {
    const doneToday   = computeHabitMetrics(dailyHabit(0), [done(0)]).healthScore
    const notDoneYet  = computeHabitMetrics(dailyHabit(0), []).healthScore
    expect(doneToday).toBeGreaterThan(notDoneYet)
  })
})

// ── Established daily habit ────────────────────────────────────────────

describe("established daily habit with a strong track record", () => {
  it("scores 100 after a perfect month including today", () => {
    // done(1)..done(30) = 30 days of history, done(0) = today
    const history = Array.from({ length: 30 }, (_, i) => done(i + 1))
    const { healthScore } = computeHabitMetrics(dailyHabit(31), [...history, done(0)])
    expect(healthScore).toBe(100)
  })

  it("scores 80 after a perfect month when today is still pending", () => {
    // 80% momentum is fully earned — today's 20% is still up for grabs
    const history = Array.from({ length: 30 }, (_, i) => done(i + 1))
    const { healthScore } = computeHabitMetrics(dailyHabit(31), history)
    expect(healthScore).toBe(80)
  })

  it("one missed day in a perfect month still gives a 'Good' score", () => {
    const history = Array.from({ length: 30 }, (_, i) => done(i + 1))
    // Drop one day from the 30-day history
    const twentyNineOutOfThirty = history.filter((_, i) => i !== 14)
    const { healthScore } = computeHabitMetrics(dailyHabit(31), twentyNineOutOfThirty)

    // 29/30 history → momentum ≈ 97, haven't done today → score ≈ 77
    // This is "Good" on the health scale — one miss doesn't crater you
    expect(healthScore).toBeGreaterThanOrEqual(70)
  })
})

describe("daily habit with poor consistency", () => {
  it("scores near zero after total neglect", () => {
    // Created 31 days ago, never done — momentum = 0, nothing today
    const { healthScore } = computeHabitMetrics(dailyHabit(31), [])
    expect(healthScore).toBe(0)
  })

  it("doing it today still contributes 20 points even with zero momentum", () => {
    const withToday    = computeHabitMetrics(dailyHabit(31), [done(0)]).healthScore
    const withoutToday = computeHabitMetrics(dailyHabit(31), []).healthScore
    expect(withToday - withoutToday).toBe(20)
  })

  it("a habit done roughly half the time scores in the middle of the range", () => {
    const halfDone = Array.from({ length: 15 }, (_, i) => done(i + 1))
    const { healthScore } = computeHabitMetrics(dailyHabit(31), halfDone)
    expect(healthScore).toBeGreaterThan(25)
    expect(healthScore).toBeLessThan(65)
  })
})

// ── Trajectory ────────────────────────────────────────────────────────

describe("trajectory reflects recent change in behaviour", () => {
  it("shows improving when you've started doing it after an initial miss", () => {
    // Created 3 days ago. Day 2 was skipped, then done every day since.
    // Previous score (as of yesterday): only 1 period of history, 0/1 done → low
    // Current score: 2 periods of history, 1/2 done + done today → higher
    const node    = dailyHabit(3)
    const entries = [done(1), done(0)] // missed day 2 ago, done yesterday and today
    const { trajectory } = computeHabitMetrics(node, entries)
    expect(trajectory).toBe("improving")
  })

  it("shows declining when you've started slipping after a good start", () => {
    // Created 2 days ago. Done the first day, then nothing.
    // Previous score (as of yesterday): 1 period of history, 1/1 done → momentum 100, score 80
    // Current score: 2 periods of history, 1/2 done → momentum 50, score 40
    // Diff = -40, well past the threshold → declining
    const node    = dailyHabit(2)
    const entries = [done(2)] // done on creation day only, not since
    const { trajectory } = computeHabitMetrics(node, entries)
    expect(trajectory).toBe("declining")
  })

  it("shows stagnating when performance is consistently perfect", () => {
    // Done every single day for a month including today
    const allDone = Array.from({ length: 31 }, (_, i) => done(i))
    const { trajectory } = computeHabitMetrics(dailyHabit(32), allDone)
    expect(trajectory).toBe("stagnating")
  })

  it("shows stagnating when consistently neglected", () => {
    // Never done — nothing changes
    const { trajectory } = computeHabitMetrics(dailyHabit(32), [])
    expect(trajectory).toBe("stagnating")
  })
})

// ── 'Not done' as the default state ──────────────────────────────────

describe("'not done' as the implied state before logging", () => {
  it("contributes nothing to the current-period score before you log", () => {
    // An explicitly-logged 'not done' and no entry at all should have the same score
    const node = dailyHabit(31, { unit: "boolean", targetFrequency: 1 })
    const history = Array.from({ length: 15 }, (_, i) => done(i + 1))

    const noEntry      = computeHabitMetrics(node, history).healthScore
    const explicitFail = computeHabitMetrics(node, [...history, notDone(0)]).healthScore

    expect(noEntry).toBe(explicitFail)
  })

  it("logging done replaces 'not done' and adds the full current-period bonus", () => {
    const node = dailyHabit(31)
    const history = Array.from({ length: 30 }, (_, i) => done(i + 1))

    const before = computeHabitMetrics(node, history).healthScore          // today pending
    const after  = computeHabitMetrics(node, [...history, done(0)]).healthScore // today done

    expect(after - before).toBe(20)
  })
})

// ── Weekly habit ───────────────────────────────────────────────────────

describe("weekly habit", () => {
  it("judges consistency over the last 4 complete weeks, not 30 days", () => {
    // Create a habit old enough to have 4+ full weeks of history.
    // Done in 3 of the 4 most recent complete weeks.
    // Week boundaries: fake now is Wednesday, so week started last Sunday.
    // Weeks going back: 4-11d ago, 11-18d ago, 18-25d ago, 25-32d ago
    const node = weeklyHabit(40)
    const entries = [
      done(5),  // week 1 (4–10 days ago)
      done(14), // week 2 (11–17 days ago)
      // week 3 (18–24 days ago) — skipped
      done(28), // week 4 (25–31 days ago)
    ]
    const { healthScore } = computeHabitMetrics(node, entries)

    // 3/4 weeks done → momentum ≈ 75, not done this week → score ≈ 60
    expect(healthScore).toBeGreaterThanOrEqual(55)
    expect(healthScore).toBeLessThanOrEqual(65)
  })

  it("scores 100 when done every week including this one", () => {
    const node = weeklyHabit(40)
    const entries = [
      done(0),  // this week
      done(5),  // week 1
      done(14), // week 2
      done(21), // week 3
      done(28), // week 4
    ]
    const { healthScore } = computeHabitMetrics(node, entries)
    expect(healthScore).toBe(100)
  })
})

// ── New habit isn't penalised for missing history ──────────────────────

describe("window shrinks for new habits", () => {
  it("a 5-day-old habit done every day scores the same as a 30-day perfect habit", () => {
    // done(0)..done(5) = today + 5 history days, matching the habit's age
    const young = Array.from({ length: 6 }, (_, i) => done(i))
    // done(0)..done(30) = today + 30 history days
    const old   = Array.from({ length: 31 }, (_, i) => done(i))

    const youngScore = computeHabitMetrics(dailyHabit(5),  young).healthScore
    const oldScore   = computeHabitMetrics(dailyHabit(31), old).healthScore

    expect(youngScore).toBe(oldScore) // both are 100 — no penalty for being new
  })

  it("a 5-day-old habit is not penalised for the 25 days that didn't exist yet", () => {
    // Done every day since creation — should score as 100%, not as 5/30
    const entries = Array.from({ length: 6 }, (_, i) => done(i)) // today + 5 history days
    const { healthScore } = computeHabitMetrics(dailyHabit(5), entries)
    expect(healthScore).toBe(100)
  })
})
