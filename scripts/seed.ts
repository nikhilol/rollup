import { db } from "../lib/db/client"
import { nodes } from "../lib/db/schema"
import dagre from "@dagrejs/dagre"
import type { InsertNode } from "../lib/db/schema"

const now = new Date().toISOString()

function n(id: string, name: string, overrides: Partial<InsertNode> = {}): InsertNode {
  return {
    id, name,
    healthScore: 50, weight: 1, trajectory: "unknown",
    resourceConsumption: null, parentId: null,
    childIds: [], dependencyIds: [], dependentIds: [],
    tags: null, currentState: null, targetState: null,
    posX: 0, posY: 0,
    kind: "area",
    unit: null, customUnit: null,
    startValue: null, targetValue: null,
    targetFrequency: null, frequencyPeriod: null,
    status: null, completion: null, deadline: null,
    createdAt: now, updatedAt: now,
    ...overrides,
  }
}

const all: InsertNode[] = [

  // ── WORK ─────────────────────────────────────────────────────────────
  n("work", "Work", {
    description: "Building something people want",
    kind: "area", weight: 3, trajectory: "stagnating",
    resourceConsumption: { timeHoursPerWeek: 50, energyLevel: "high" },
    childIds: ["work-product", "work-growth", "work-ops"],
    tags: ["primary"],
  }),

  n("work-product", "Product", {
    kind: "area", weight: 2, trajectory: "declining",
    resourceConsumption: { timeHoursPerWeek: 30, energyLevel: "high" },
    parentId: "work",
    childIds: ["work-core-loop", "work-retention", "work-velocity"],
  }),
  n("work-core-loop", "Core Loop", {
    description: "Is the central product experience working?",
    kind: "metric", unit: "custom", customUnit: "DAU",
    healthScore: 28, trajectory: "declining",
    parentId: "work-product",
    currentState: "~40 DAU, unclear value prop",
    targetState: "500 DAU with clear aha-moment",
    startValue: 0, targetValue: 500,
    dependencyIds: ["health-sleep", "health-mental"],
  }),
  n("work-retention", "D7 Retention", {
    description: "Users returning after their first session",
    kind: "metric", unit: "%",
    healthScore: 32, trajectory: "declining",
    parentId: "work-product",
    currentState: "11%", targetState: "40%",
    startValue: 0, targetValue: 40,
    dependencyIds: ["health-mental"],
  }),
  n("work-velocity", "Shipping Velocity", {
    description: "Experiments shipped and measured per week",
    kind: "metric", unit: "custom", customUnit: "releases/wk",
    healthScore: 58, trajectory: "improving",
    resourceConsumption: { timeHoursPerWeek: 8, energyLevel: "high" },
    parentId: "work-product",
    currentState: "~1.5/week", targetState: "3+ experiments/week",
    startValue: 0, targetValue: 3,
  }),

  n("work-growth", "Growth", {
    kind: "area", weight: 1, trajectory: "improving",
    resourceConsumption: { timeHoursPerWeek: 12, energyLevel: "medium" },
    parentId: "work",
    childIds: ["work-acquisition", "work-revenue"],
  }),
  n("work-acquisition", "User Acquisition", {
    kind: "metric", unit: "custom", customUnit: "signups/wk",
    healthScore: 62, trajectory: "improving",
    parentId: "work-growth",
    currentState: "~90 signups/week", targetState: "500 signups/week",
    startValue: 0, targetValue: 500,
  }),
  n("work-revenue", "Revenue", {
    kind: "metric", unit: "custom", customUnit: "$/mo",
    healthScore: 15, trajectory: "declining",
    resourceConsumption: { money: -1500 },
    parentId: "work-growth",
    currentState: "$0 MRR", targetState: "$10k MRR",
    startValue: 0, targetValue: 10000,
  }),

  n("work-ops", "Operations", {
    kind: "area", weight: 1, trajectory: "stagnating",
    resourceConsumption: { timeHoursPerWeek: 8, energyLevel: "medium" },
    parentId: "work",
    childIds: ["work-hiring", "work-docs"],
  }),
  n("work-hiring", "Hiring", {
    description: "Finding the first team member",
    kind: "task", status: "not_started",
    healthScore: 20, trajectory: "stagnating",
    parentId: "work-ops",
    currentState: "Solo, no pipeline",
    targetState: "First hire onboarded",
    dependencyIds: ["finance-runway"],
  }),
  n("work-docs", "Documentation", {
    description: "Internal processes and knowledge base",
    kind: "habit", unit: "boolean",
    targetFrequency: 1, frequencyPeriod: "week",
    healthScore: 65, trajectory: "improving",
    parentId: "work-ops",
    currentState: "Basic README, scattered notes",
    targetState: "Runbook for every key process",
  }),

  // ── HEALTH ────────────────────────────────────────────────────────────
  n("health", "Health", {
    description: "Physical and mental foundation — everything else depends on this",
    kind: "area", weight: 3, trajectory: "declining",
    resourceConsumption: { timeHoursPerWeek: 8, energyLevel: "medium" },
    childIds: ["health-sleep", "health-exercise", "health-nutrition", "health-mental", "health-stress"],
    tags: ["foundation"],
  }),

  n("health-sleep", "Sleep", {
    description: "Consistency and quality of sleep",
    kind: "metric", unit: "hours",
    healthScore: 30, trajectory: "declining",
    parentId: "health",
    currentState: "5.5 hrs avg, inconsistent schedule",
    targetState: "8 hrs, consistent 23:00–07:00",
    startValue: 4, targetValue: 8,
    dependentIds: ["work-core-loop", "health-mental", "health-stress", "chess-tactics", "chess-games", "rels-romantic"],
    tags: ["critical"],
  }),
  n("health-exercise", "Exercise", {
    kind: "habit", unit: "boolean",
    targetFrequency: 5, frequencyPeriod: "week",
    healthScore: 74, trajectory: "improving",
    resourceConsumption: { timeHoursPerWeek: 5, energyLevel: "medium" },
    parentId: "health",
    currentState: "4–5x/week, weights + runs",
    targetState: "5x/week, structured programme",
    dependentIds: ["health-mental"],
  }),
  n("health-nutrition", "Nutrition", {
    kind: "metric", unit: "%",
    healthScore: 60, trajectory: "stagnating",
    parentId: "health",
    currentState: "Mostly clean, 3–4 takeaways/week",
    targetState: "Whole food 90% of meals, <1 takeaway/week",
    startValue: 0, targetValue: 100,
  }),
  n("health-mental", "Mental Health", {
    description: "Baseline stress, emotional regulation, mental clarity",
    kind: "metric", unit: "%",
    healthScore: 35, trajectory: "declining",
    parentId: "health",
    currentState: "High chronic stress, anxious about metrics",
    targetState: "Low baseline stress, present and regulated",
    dependencyIds: ["health-exercise"],
    dependentIds: ["work-core-loop", "work-retention", "rels-social"],
    tags: ["critical"],
  }),
  n("health-stress", "Stress Practice", {
    description: "Active decompression — journaling, walks, breathing",
    kind: "habit", unit: "boolean",
    targetFrequency: 1, frequencyPeriod: "day",
    healthScore: 38, trajectory: "stagnating",
    parentId: "health",
    currentState: "No consistent routine",
    targetState: "Daily decompression, ≤30 min",
    dependencyIds: ["health-sleep"],
  }),

  // ── RELATIONSHIPS ─────────────────────────────────────────────────────
  n("rels", "Relationships", {
    kind: "area", weight: 2, trajectory: "stagnating",
    resourceConsumption: { timeHoursPerWeek: 5, energyLevel: "medium" },
    childIds: ["rels-friends", "rels-family", "rels-romantic", "rels-social"],
    tags: ["social"],
  }),

  n("rels-friends", "Close Friends", {
    kind: "metric", unit: "%",
    healthScore: 63, trajectory: "stagnating",
    parentId: "rels",
    currentState: "See them 2x/month, group chats active",
    targetState: "Monthly 1:1s, deeper conversations",
  }),
  n("rels-family", "Family", {
    kind: "metric", unit: "%",
    healthScore: 75, trajectory: "improving",
    parentId: "rels",
    currentState: "Weekly calls, solid relationship",
    targetState: "More present, regular visits",
  }),
  n("rels-romantic", "Romantic Life", {
    kind: "metric", unit: "%",
    healthScore: 38, trajectory: "declining",
    parentId: "rels",
    currentState: "Single, no time or energy for dating",
    targetState: "In a healthy, growing relationship",
    dependencyIds: ["health-sleep"],
  }),
  n("rels-social", "Social Energy", {
    kind: "metric", unit: "%",
    healthScore: 42, trajectory: "stagnating",
    parentId: "rels",
    currentState: "Drained after work, skipping events",
    targetState: "Energised, genuinely interested in others",
    dependencyIds: ["health-mental"],
  }),

  // ── FINANCES ──────────────────────────────────────────────────────────
  n("finance", "Finances", {
    kind: "area", weight: 1, trajectory: "stagnating",
    resourceConsumption: { timeHoursPerWeek: 2 },
    childIds: ["finance-savings", "finance-runway", "finance-investments"],
    tags: ["stability"],
  }),

  n("finance-savings", "Personal Savings", {
    kind: "metric", unit: "custom", customUnit: "months",
    healthScore: 55, trajectory: "stagnating",
    parentId: "finance",
    currentState: "3.5 months", targetState: "6 months emergency fund",
    startValue: 0, targetValue: 6,
  }),
  n("finance-runway", "Startup Runway", {
    kind: "metric", unit: "custom", customUnit: "months",
    healthScore: 44, trajectory: "declining",
    resourceConsumption: { money: -1500 },
    parentId: "finance",
    currentState: "~9 months at current burn",
    targetState: "18 months or default-alive",
    startValue: 0, targetValue: 18,
    dependentIds: ["work-hiring"],
  }),
  n("finance-investments", "Investments", {
    kind: "metric", unit: "%",
    healthScore: 72, trajectory: "improving",
    parentId: "finance",
    currentState: "Index funds, monthly contributions",
    targetState: "Diversified, tax-optimised portfolio",
  }),

  // ── LEARNING ──────────────────────────────────────────────────────────
  n("learning", "Learning", {
    kind: "area", weight: 1, trajectory: "improving",
    resourceConsumption: { timeHoursPerWeek: 5, energyLevel: "low" },
    childIds: ["learning-reading", "learning-technical", "learning-writing"],
    tags: ["growth"],
  }),

  n("learning-reading", "Reading", {
    kind: "habit", unit: "minutes",
    targetFrequency: 30, frequencyPeriod: "day",
    healthScore: 80, trajectory: "improving",
    parentId: "learning",
    currentState: "~30 min/day, 2 books/month",
    targetState: "1 book/week across varied subjects",
  }),
  n("learning-technical", "Technical Depth", {
    kind: "habit", unit: "hours",
    targetFrequency: 5, frequencyPeriod: "week",
    healthScore: 65, trajectory: "improving",
    parentId: "learning",
    currentState: "Strong full-stack, exploring ML",
    targetState: "Confident AI/ML and systems design",
  }),
  n("learning-writing", "Writing", {
    kind: "habit", unit: "boolean",
    targetFrequency: 1, frequencyPeriod: "week",
    healthScore: 44, trajectory: "stagnating",
    parentId: "learning",
    currentState: "No consistent habit, occasional drafts",
    targetState: "Weekly published piece, growing audience",
  }),

  // ── CHESS ─────────────────────────────────────────────────────────────
  n("chess", "Chess", {
    description: "Getting good — tactical sharpness and strategic understanding",
    kind: "area", weight: 1, trajectory: "improving",
    resourceConsumption: { timeHoursPerWeek: 4, energyLevel: "low" },
    childIds: ["chess-rating", "chess-tactics", "chess-openings", "chess-games"],
    tags: ["hobby"],
  }),

  n("chess-rating", "Rating", {
    kind: "metric", unit: "custom", customUnit: "elo",
    healthScore: 52, trajectory: "improving",
    parentId: "chess",
    currentState: "820 ELO", targetState: "1500 ELO",
    startValue: 500, targetValue: 1500,
  }),
  n("chess-tactics", "Tactics Training", {
    description: "Daily puzzle practice",
    kind: "habit", unit: "custom", customUnit: "puzzles",
    targetFrequency: 20, frequencyPeriod: "day",
    healthScore: 68, trajectory: "improving",
    parentId: "chess",
    currentState: "~20 puzzles/day", targetState: "30+ puzzles/day",
    dependencyIds: ["health-sleep"],
  }),
  n("chess-openings", "Openings Study", {
    kind: "habit", unit: "minutes",
    targetFrequency: 20, frequencyPeriod: "day",
    healthScore: 44, trajectory: "stagnating",
    parentId: "chess",
    currentState: "Basic e4/e5, ~5 moves deep",
    targetState: "Solid repertoire to move 15",
  }),
  n("chess-games", "Daily Games", {
    kind: "habit", unit: "boolean",
    targetFrequency: 1, frequencyPeriod: "day",
    healthScore: 70, trajectory: "improving",
    parentId: "chess",
    currentState: "1–2 games most days",
    targetState: "At least 1 game every day",
    dependencyIds: ["health-sleep"],
  }),
]

// ── Dagre layout ──────────────────────────────────────────────────────

function computePositions(items: InsertNode[]): Map<string, { x: number; y: number }> {
  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir: "TB", nodesep: 70, ranksep: 110 })
  g.setDefaultEdgeLabel(() => ({}))

  items.forEach((item) => g.setNode(item.id!, { width: 200, height: 70 }))
  items.forEach((item) => {
    const childIds = (item.childIds as string[]) ?? []
    childIds.forEach((childId) => g.setEdge(item.id!, childId))
  })

  dagre.layout(g)

  const positions = new Map<string, { x: number; y: number }>()
  items.forEach((item) => {
    const pos = g.node(item.id!)
    if (pos) positions.set(item.id!, { x: pos.x - 100, y: pos.y - 35 })
  })

  return positions
}

// ── Seed ──────────────────────────────────────────────────────────────

async function seed() {
  db.delete(nodes).run()

  const positions = computePositions(all)
  const withPositions = all.map((item) => {
    const pos = positions.get(item.id!)
    return pos ? { ...item, posX: pos.x, posY: pos.y } : item
  })

  for (const item of withPositions) {
    db.insert(nodes).values(item).run()
  }

  console.log(`✓ Seeded ${withPositions.length} nodes to ~/.rollup/app.db`)
}

seed().catch(console.error)
