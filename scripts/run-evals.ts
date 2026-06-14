import { runAiChat } from "../lib/ai"
import type {
  Node,
  AiOperation,
  AiCreateNodeOp,
  AiUpdateNodeOp,
  AiLogEntryOp,
  AiDeleteNodeOp,
  NodeKind,
} from "../lib/types"

// ── Fixture helper ────────────────────────────────────────────────────

function node(id: string, name: string, kind: NodeKind, overrides: Partial<Node> = {}): Node {
  return {
    id, name, kind,
    healthScore: 50, weight: 1, trajectory: "unknown",
    resourceConsumption: {}, childIds: [], dependencyIds: [], dependentIds: [],
    posX: 0, posY: 0,
    createdAt: "2024-01-01T00:00:00Z",
    updatedAt: "2024-01-01T00:00:00Z",
    ...overrides,
  }
}

// ── Check helpers ─────────────────────────────────────────────────────

type CheckResult = { pass: boolean; reason: string }
type Checker = (ops: AiOperation[]) => CheckResult

const pass = (reason: string): CheckResult => ({ pass: true, reason })
const fail = (reason: string): CheckResult => ({ pass: false, reason })

function nameLike(actual: string | undefined, expected: string): boolean {
  return !!actual && actual.toLowerCase().includes(expected.toLowerCase())
}

function all(...checkers: Checker[]): Checker {
  return (ops) => {
    for (const c of checkers) {
      const r = c(ops)
      if (!r.pass) return r
    }
    return pass("all checks passed")
  }
}

function hasOpType(type: string): Checker {
  return (ops) =>
    ops.some((o) => o.op === type)
      ? pass(`found ${type}`)
      : fail(`no ${type} operation found`)
}

function opCount(type: string, n: number, mode: "exactly" | "at_least" = "exactly"): Checker {
  return (ops) => {
    const count = ops.filter((o) => o.op === type).length
    if (mode === "exactly" && count === n) return pass(`exactly ${n} ${type}`)
    if (mode === "at_least" && count >= n) return pass(`${count} >= ${n} ${type}`)
    return fail(`expected ${mode === "at_least" ? "at least " : ""}${n} ${type}, got ${count}`)
  }
}

function noOps(): Checker {
  return (ops) =>
    ops.length === 0
      ? pass("no operations (correct)")
      : fail(`expected 0 operations, got ${ops.length}`)
}

function hasCreate(
  matcher: Partial<AiCreateNodeOp> & { nameLike?: string; parentLike?: string },
): Checker {
  return (ops) => {
    const creates = ops.filter((o): o is AiCreateNodeOp => o.op === "create_node")
    const match = creates.find((o) => {
      if (matcher.kind && o.kind !== matcher.kind) return false
      if (matcher.nameLike && !nameLike(o.name, matcher.nameLike)) return false
      if (matcher.parentLike) {
        const byName = nameLike(o.parentName, matcher.parentLike)
        const byId = nameLike(o.parentId, matcher.parentLike)
        if (!byName && !byId) return false
      }
      if (matcher.unit && o.unit !== matcher.unit) return false
      if (matcher.targetFrequency != null && o.targetFrequency !== matcher.targetFrequency) return false
      if (matcher.frequencyPeriod && o.frequencyPeriod !== matcher.frequencyPeriod) return false
      if (matcher.startValue != null && o.startValue !== matcher.startValue) return false
      if (matcher.targetValue != null && o.targetValue !== matcher.targetValue) return false
      if (matcher.status && o.status !== matcher.status) return false
      return true
    })
    return match
      ? pass(`create_node "${match.name}"`)
      : fail(`no create_node matching ${JSON.stringify(matcher)}`)
  }
}

function hasUpdate(
  matcher: {
    nodeNameLike?: string
    nodeId?: string
    status?: string
    parentId?: string
    weight?: (w: number) => boolean
    currentStateLike?: string
  },
): Checker {
  return (ops) => {
    const updates = ops.filter((o): o is AiUpdateNodeOp => o.op === "update_node")
    const match = updates.find((o) => {
      if (matcher.nodeId && o.nodeId !== matcher.nodeId && !nameLike(o.nodeName, matcher.nodeId)) return false
      if (matcher.nodeNameLike && !nameLike(o.nodeName, matcher.nodeNameLike) && !nameLike(o.nodeId, matcher.nodeNameLike)) return false
      if (matcher.status && o.status !== matcher.status) return false
      if (matcher.parentId && o.parentId !== matcher.parentId) return false
      if (matcher.weight && (o.weight == null || !matcher.weight(o.weight))) return false
      if (matcher.currentStateLike) {
        const cs = String(o.currentState ?? "")
        if (!cs.includes(matcher.currentStateLike)) return false
      }
      return true
    })
    return match ? pass("matching update_node") : fail(`no update_node matching ${JSON.stringify(matcher)}`)
  }
}

function hasLog(
  matcher: {
    nodeNameLike?: string
    nodeId?: string
    value?: string | number | boolean | ((v: string | number | boolean) => boolean)
  },
): Checker {
  return (ops) => {
    const logs = ops.filter((o): o is AiLogEntryOp => o.op === "log_entry")
    const match = logs.find((o) => {
      if (matcher.nodeId && o.nodeId !== matcher.nodeId && !nameLike(o.nodeName, matcher.nodeId)) return false
      if (matcher.nodeNameLike && !nameLike(o.nodeName, matcher.nodeNameLike) && !nameLike(o.nodeId, matcher.nodeNameLike)) return false
      if (matcher.value !== undefined) {
        if (typeof matcher.value === "function") {
          if (!matcher.value(o.value)) return false
        } else {
          const same = o.value === matcher.value
          const truthy = (matcher.value === true && o.value === "true") || (matcher.value === "true" && o.value === true)
          const numeric = typeof matcher.value === "number" && Number(o.value) === matcher.value
          if (!same && !truthy && !numeric) return false
        }
      }
      return true
    })
    return match ? pass(`log_entry value=${match.value}`) : fail(`no log_entry matching ${JSON.stringify(matcher)}`)
  }
}

function hasDelete(matcher: { nodeNameLike?: string; nodeId?: string }): Checker {
  return (ops) => {
    const deletes = ops.filter((o): o is AiDeleteNodeOp => o.op === "delete_node")
    const match = deletes.find((o) => {
      if (matcher.nodeId && o.nodeId !== matcher.nodeId && !nameLike(o.nodeName, matcher.nodeId)) return false
      if (matcher.nodeNameLike && !nameLike(o.nodeName, matcher.nodeNameLike) && !nameLike(o.nodeId, matcher.nodeNameLike)) return false
      return true
    })
    return match ? pass("delete_node found") : fail(`no delete_node matching ${JSON.stringify(matcher)}`)
  }
}

function noDeleteFor(nodeNameLike: string): Checker {
  return (ops) => {
    const deletes = ops.filter((o): o is AiDeleteNodeOp => o.op === "delete_node")
    const bad = deletes.find(
      (o) => nameLike(o.nodeName, nodeNameLike) || nameLike(o.nodeId, nodeNameLike),
    )
    return bad ? fail(`"${nodeNameLike}" was unexpectedly deleted`) : pass(`"${nodeNameLike}" not deleted`)
  }
}

// ── Eval cases ────────────────────────────────────────────────────────

interface EvalCase {
  id: string
  category: string
  description: string
  graph: Node[]
  message: string
  check: Checker
}

const CASES: EvalCase[] = [
  // ── simple create ────────────────────────────────────────────────────
  {
    id: "create_habit_empty",
    category: "simple_create",
    description: "Creates a daily meditation habit from scratch",
    graph: [],
    message: "I want to do daily meditation",
    check: hasCreate({ kind: "habit", targetFrequency: 1, frequencyPeriod: "day" }),
  },
  {
    id: "create_metric_with_values",
    category: "simple_create",
    description: "Creates a weight metric with start and target values",
    graph: [],
    message: "I want to track my weight. I currently weigh 82kg and want to get to 75kg",
    check: hasCreate({ kind: "metric", startValue: 82, targetValue: 75 }),
  },
  {
    id: "create_task_with_deadline",
    category: "simple_create",
    description: "Creates a task node with a deadline",
    graph: [],
    message: "I need to finish my tax return by 2025-01-31",
    check: (ops) => {
      const creates = ops.filter((o): o is AiCreateNodeOp => o.op === "create_node")
      const task = creates.find((o) => o.kind === "task" && !!o.deadline)
      return task ? pass(`task with deadline=${task.deadline}`) : fail("no task create_node with deadline")
    },
  },
  {
    id: "create_habit_under_parent",
    category: "simple_create",
    description: "Creates a habit nested under an existing area",
    graph: [node("health", "Health", "area")],
    message: "Add a sleep habit under Health, I want to get 8 hours a night",
    check: hasCreate({ kind: "habit", parentLike: "health" }),
  },

  // ── multi-node create ─────────────────────────────────────────────────
  {
    id: "create_area_with_children",
    category: "multi_create",
    description: "Creates an area node plus child habit nodes in one shot",
    graph: [],
    message: "I want to track my fitness: gym 3 times a week and daily running",
    check: all(
      hasCreate({ kind: "area", nameLike: "fitness" }),
      hasCreate({ kind: "habit", targetFrequency: 3, frequencyPeriod: "week" }),
      hasCreate({ kind: "habit", targetFrequency: 1, frequencyPeriod: "day" }),
    ),
  },
  {
    id: "create_siblings_with_weights",
    category: "multi_create",
    description: "Assigns higher weight to the more important sibling on create",
    graph: [node("life", "Life", "area")],
    message: "Add Health (critically important) and Hobbies (low priority) under Life",
    check: (ops) => {
      const creates = ops.filter((o): o is AiCreateNodeOp => o.op === "create_node")
      const health = creates.find((o) => nameLike(o.name, "health"))
      const hobbies = creates.find((o) => nameLike(o.name, "hobb"))
      if (!health) return fail("no Health create_node")
      if (!hobbies) return fail("no Hobbies create_node")
      const hw = health.weight ?? 3
      const hbw = hobbies.weight ?? 3
      return hw > hbw
        ? pass(`Health weight (${hw}) > Hobbies weight (${hbw})`)
        : fail(`Health weight (${hw}) not > Hobbies weight (${hbw})`)
    },
  },

  // ── update ────────────────────────────────────────────────────────────
  {
    id: "update_task_status",
    category: "update",
    description: "Sets a task status to in_progress",
    graph: [node("tax", "Tax Return", "task", { status: "not_started" })],
    message: "I've started working on my tax return",
    check: hasUpdate({ nodeNameLike: "tax", status: "in_progress" }),
  },
  {
    id: "update_task_complete",
    category: "update",
    description: "Marks a task as complete",
    graph: [node("cv", "Update CV", "task", { status: "in_progress" })],
    message: "I finished updating my CV",
    check: hasUpdate({ nodeNameLike: "cv", status: "complete" }),
  },
  {
    id: "reweight_existing_nodes",
    category: "update",
    description: "Updates weights to reflect a change in relative priorities",
    graph: [
      node("health", "Health", "area", { weight: 1 }),
      node("finance", "Finance", "area", { weight: 1 }),
    ],
    message: "Make health much more important than finance",
    check: (ops) => {
      const updates = ops.filter((o): o is AiUpdateNodeOp => o.op === "update_node")
      const healthUp = updates.find((o) => nameLike(o.nodeName ?? o.nodeId, "health"))
      const financeUp = updates.find((o) => nameLike(o.nodeName ?? o.nodeId, "finance"))
      if (!healthUp?.weight) return fail("no weight update for Health")
      if (!financeUp?.weight) return fail("no weight update for Finance")
      return healthUp.weight > financeUp.weight
        ? pass(`Health (${healthUp.weight}) > Finance (${financeUp.weight})`)
        : fail(`Health weight (${healthUp.weight}) not > Finance weight (${financeUp.weight})`)
    },
  },

  // ── log entry ─────────────────────────────────────────────────────────
  {
    id: "log_metric_value",
    category: "log_entry",
    description: "Logs a numeric value for a metric node",
    graph: [node("weight", "Weight", "metric", { unit: "custom", customUnit: "kg" })],
    message: "I weighed myself this morning — 78kg",
    check: hasLog({ nodeNameLike: "weight", value: 78 }),
  },
  {
    id: "log_habit_boolean",
    category: "log_entry",
    description: "Logs a boolean completion for a daily habit",
    graph: [node("meditation", "Meditation", "habit", { unit: "boolean" })],
    message: "I meditated today",
    check: hasLog({ nodeNameLike: "medit", value: true }),
  },
  {
    id: "log_metric_and_update_state",
    category: "log_entry",
    description: "Logs a new metric value AND updates currentState",
    graph: [
      node("chess-rating", "Chess Rating", "metric", {
        unit: "custom", customUnit: "elo", currentState: "800",
      }),
    ],
    message: "I just hit 920 elo on chess!",
    check: all(
      hasLog({ nodeNameLike: "chess", value: (v) => Number(v) === 920 }),
      hasUpdate({ nodeNameLike: "chess", currentStateLike: "920" }),
    ),
  },

  // ── delete ─────────────────────────────────────────────────────────────
  {
    id: "delete_single_node",
    category: "delete",
    description: "Deletes a single named node",
    graph: [node("morning-pages", "Morning Pages", "habit")],
    message: "Remove my morning pages habit",
    check: hasDelete({ nodeNameLike: "morning" }),
  },
  {
    id: "delete_multiple_completed",
    category: "delete",
    description: "Deletes all completed tasks without touching in-progress ones",
    graph: [
      node("task-buy",  "Buy Groceries",  "task", { status: "complete" }),
      node("task-call", "Call Dentist",   "task", { status: "complete" }),
      node("task-read", "Read Book",      "task", { status: "in_progress" }),
    ],
    message: "Clean up — delete all my completed tasks",
    check: all(
      opCount("delete_node", 2, "at_least"),
      noDeleteFor("Read Book"),
    ),
  },

  // ── move ──────────────────────────────────────────────────────────────
  {
    id: "move_node_to_parent",
    category: "move",
    description: "Moves a node to a different parent via update_node with parentId",
    graph: [
      node("sports",  "Sports",  "area",  { childIds: ["running"] }),
      node("running", "Running", "habit", { parentId: "sports" }),
      node("fitness", "Fitness", "area"),
    ],
    message: "Move my running habit under Fitness",
    check: hasUpdate({ nodeNameLike: "running", parentId: "fitness" }),
  },

  // ── no-op ─────────────────────────────────────────────────────────────
  {
    id: "no_op_question",
    category: "no_op",
    description: "Returns no operations for a pure informational question",
    graph: [
      node("chess",      "Chess",      "habit"),
      node("meditation", "Meditation", "habit"),
      node("running",    "Running",    "habit"),
    ],
    message: "How many habits am I currently tracking?",
    check: noOps(),
  },

  // ── resource consumption ──────────────────────────────────────────────
  {
    id: "create_with_resource_consumption",
    category: "resource",
    description: "Sets resourceConsumption fields from natural language",
    graph: [],
    message: "Add a gym workout habit — it takes about 5 hours a week and is quite tiring",
    check: (ops) => {
      const creates = ops.filter((o): o is AiCreateNodeOp => o.op === "create_node")
      const match = creates.find((o) => {
        const rc = o.resourceConsumption
        if (!rc) return false
        const hours = rc.timeHoursPerWeek
        const energy = rc.energyLevel
        return hours != null && hours >= 4 && hours <= 6 && (energy === "medium" || energy === "high")
      })
      return match
        ? pass(`resourceConsumption.timeHoursPerWeek=${match.resourceConsumption!.timeHoursPerWeek}, energyLevel=${match.resourceConsumption!.energyLevel}`)
        : fail("no create_node with timeHoursPerWeek≈5 and medium/high energyLevel")
    },
  },
]

// ── Runner ────────────────────────────────────────────────────────────

interface RunResult {
  evalCase: EvalCase
  pass: boolean
  reason: string
  durationMs: number
  ops: AiOperation[]
}

async function runCase(c: EvalCase): Promise<RunResult> {
  const start = Date.now()
  try {
    const response = await runAiChat(c.message, c.graph)
    const result = c.check(response.operations)
    return { evalCase: c, ...result, durationMs: Date.now() - start, ops: response.operations }
  } catch (e) {
    return { evalCase: c, pass: false, reason: `threw: ${e}`, durationMs: Date.now() - start, ops: [] }
  }
}

async function main() {
  const args = process.argv.slice(2)
  const filterCategory = args.find((a) => a.startsWith("--category="))?.split("=")[1]
  const verbose = args.includes("--verbose")

  const cases = filterCategory ? CASES.filter((c) => c.category === filterCategory) : CASES

  console.log(`\nRunning ${cases.length} eval case${cases.length !== 1 ? "s" : ""}${filterCategory ? ` [${filterCategory}]` : ""}...\n`)

  const results: RunResult[] = []

  for (const c of cases) {
    process.stdout.write(`  ${c.id.padEnd(38)} `)
    const r = await runCase(c)
    results.push(r)

    if (r.pass) {
      console.log(`\x1b[32m✓\x1b[0m  ${r.durationMs}ms`)
    } else {
      console.log(`\x1b[31m✗\x1b[0m  ${r.durationMs}ms\n    \x1b[2m${r.reason}\x1b[0m`)
      if (verbose) {
        console.log(`    ops: ${JSON.stringify(r.ops, null, 2).replace(/\n/g, "\n    ")}`)
      }
    }
  }

  const passed = results.filter((r) => r.pass).length
  const pct = Math.round((passed / results.length) * 100)

  console.log(`\n${"─".repeat(52)}`)
  console.log(`Results: ${passed}/${results.length} passed (${pct}%)`)

  // By category
  const categories = [...new Set(cases.map((c) => c.category))]
  if (categories.length > 1) {
    console.log("\nBy category:")
    for (const cat of categories) {
      const catResults = results.filter((r) => r.evalCase.category === cat)
      const catPassed = catResults.filter((r) => r.pass).length
      const bar = "█".repeat(catPassed) + "░".repeat(catResults.length - catPassed)
      console.log(`  ${cat.padEnd(20)} ${bar}  ${catPassed}/${catResults.length}`)
    }
  }

  const failed = results.filter((r) => !r.pass)
  if (failed.length > 0) {
    console.log("\nFailed:")
    for (const r of failed) {
      console.log(`  ✗ ${r.evalCase.id}: ${r.reason}`)
    }
  }

  console.log()
  process.exit(failed.length > 0 ? 1 : 0)
}

main().catch(console.error)
