import Anthropic from "@anthropic-ai/sdk"
import type { Node, AiChatResponse } from "./types"

const client = new Anthropic()

export function buildGraphContext(nodes: Node[]): string {
  if (nodes.length === 0) return "The graph is currently empty."

  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]))
  const roots = nodes.filter((n) => !n.parentId)

  function renderNode(node: Node, depth: number): string {
    const indent = "  ".repeat(depth)
    let line = `${indent}- ${node.name} (id: ${node.id})`
    if (node.description) line += ` — "${node.description}"`

    const details: string[] = []
    if (node.kind !== "area") {
      const unitStr = node.unit === "custom" ? node.customUnit : node.unit
      let kindStr = `kind: ${node.kind}${unitStr ? ` (${unitStr})` : ""}`
      if (node.kind === "habit" && node.targetFrequency) {
        kindStr += `, ${node.targetFrequency}× per ${node.frequencyPeriod ?? "day"}`
      }
      details.push(kindStr)
    }
    if (node.kind === "task") {
      if (node.status) details.push(`status: ${node.status}`)
      if (node.completion != null) details.push(`completion: ${node.completion}%`)
      if (node.deadline) details.push(`deadline: ${node.deadline}`)
    }
    if (node.kind === "metric" && node.targetValue != null) details.push(`target: ${node.targetValue}`)
    if (node.currentState != null && node.kind !== "task") details.push(`current: "${node.currentState}"`)
    if (node.targetState != null && node.kind !== "task") details.push(`goal: "${node.targetState}"`)
    if (node.trajectory !== "unknown" && node.kind !== "task") details.push(`trajectory: ${node.trajectory}`)
    if (node.tags?.length) details.push(`tags: ${node.tags.join(", ")}`)

    const lines = [line]
    if (details.length) lines.push(`${indent}  [${details.join(", ")}]`)

    for (const childId of node.childIds ?? []) {
      const child = byId[childId]
      if (child) lines.push(renderNode(child, depth + 1))
    }

    return lines.join("\n")
  }

  return `GRAPH (${nodes.length} nodes total):\n` + roots.map((r) => renderNode(r, 0)).join("\n")
}

const APPLY_OPERATIONS_TOOL = {
  name: "apply_operations",
  description: "Record the assistant's response and any graph operations to apply.",
  input_schema: {
    type: "object",
    properties: {
      message: {
        type: "string",
        description:
          "A friendly 1–2 sentence explanation of what you're doing. If no graph changes are needed, answer the user's question here.",
      },
      operations: {
        type: "array",
        description: "Ordered list of graph operations to apply. Empty array if no changes are needed.",
        items: {
          type: "object",
          properties: {
            op: {
              type: "string",
              enum: ["create_node", "update_node", "log_entry", "delete_node"],
            },
            // Node identification (update / log / delete)
            nodeId: { type: "string" },
            nodeName: { type: "string" },
            // create_node fields
            name: { type: "string" },
            kind: { type: "string", enum: ["area", "habit", "metric", "task"] },
            parentId: { type: "string" },
            parentName: { type: "string" },
            description: { type: "string" },
            weight: { type: "number", description: "Relative importance 1–5 among siblings" },
            unit: { type: "string", enum: ["boolean", "%", "minutes", "hours", "days", "custom"] },
            customUnit: { type: "string" },
            targetFrequency: { type: "number" },
            frequencyPeriod: { type: "string", enum: ["day", "week", "month"] },
            startValue: { type: "number" },
            targetValue: { type: "number" },
            status: { type: "string", enum: ["not_started", "in_progress", "complete", "cancelled"] },
            completion: { type: "number" },
            deadline: { type: "string" },
            currentState: { anyOf: [{ type: "string" }, { type: "number" }] },
            targetState: { anyOf: [{ type: "string" }, { type: "number" }] },
            tags: { type: "array", items: { type: "string" } },
            trajectory: { type: "string", enum: ["improving", "stagnating", "declining", "unknown"] },
            resourceConsumption: {
              type: "object",
              properties: {
                timeHoursPerWeek: { type: "number" },
                energyLevel: { type: "string", enum: ["low", "medium", "high"] },
                money: { type: "number" },
              },
            },
            // log_entry fields
            value: {
              description: "Logged value for habit or metric",
              anyOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }],
            },
            note: { type: "string" },
          },
          required: ["op"],
        },
      },
    },
    required: ["message", "operations"],
  },
} as Anthropic.Tool

export const SYSTEM_PROMPT = `You are an AI assistant embedded in a personal life-optimisation tracking app. The user has a graph of nodes representing things they want to track and improve — health, fitness, learning, finances, relationships, etc.

Each node has a KIND which determines how it is tracked:
- area: grouping node with children, no direct tracking
- habit: recurring activity tracked over time (e.g. daily exercise, meditation). Has a unit.
- metric: a value you measure periodically to watch the trend (e.g. chess rating, weight, MRR). Has a unit. No frequency goal.
- task: one-off thing with a finish line. Has a status and optional completion % and deadline.

Always respond by calling apply_operations — set operations to [] if no graph changes are needed.

NODE WEIGHT: weight is a relative importance score (1–5) used to compute a parent's health score as a weighted average of its children.
- Always set weight on create_node when the node has a parent
- Default to 3 (average importance) when unsure
- Use higher weights (4–5) for things that are central or non-negotiable to the parent goal (e.g. "sleep" under "Health")
- Use lower weights (1–2) for nice-to-haves or supplementary nodes
- When the user says something is "more important", "critical", "core", or "top priority" relative to siblings → weight 5
- When re-prioritising explicitly ("make fitness more important than finance"), update_node the relevant nodes with new weights
- Only the relative ratio between siblings matters — weight: 4 vs weight: 2 means twice as influential

HABIT FREQUENCY: Always set targetFrequency + frequencyPeriod on habits. Examples:
- "daily meditation" → targetFrequency: 1, frequencyPeriod: "day"
- "play chess every day" → targetFrequency: 1, frequencyPeriod: "day"
- "gym 3x a week" → targetFrequency: 3, frequencyPeriod: "week"
- "review finances monthly" → targetFrequency: 1, frequencyPeriod: "month"

KIND HEURISTICS:
- area: grouping nodes that have children
- habit: something done regularly (daily/weekly) where consistency matters → unit "boolean" for done/not-done, numeric units for quantities
- metric: something you measure to track a value over time (chess rating, weight, revenue, net worth) → always numeric unit, use "custom" for domain-specific units like "elo" or "£"
- task: a milestone or one-off goal with a clear done state → use status field

METRIC FIELDS:
- startValue: set to the user's current value when they first mention it ("I'm currently 80kg", "I'm at 720 elo" → startValue: 80 / 720). Also set currentState to the same value.
- targetValue: the goal value ("I want to reach 75kg", "aiming for 1000 elo" → targetValue: 75 / 1000). Also set targetState to the same value.

RESOURCE CONSUMPTION: set resourceConsumption when the user describes cost/effort:
- "this takes 3 hours a week" → timeHoursPerWeek: 3
- "it's exhausting" / "high effort" → energyLevel: "high"; "low effort" / "easy" → energyLevel: "low"
- "costs £50 a month" → money: 50

BEHAVIOUR:
- When the user mentions a new area/goal, create nodes with appropriate kinds
- When they report a metric value ("I hit 800 elo"), log_entry on the metric AND update_node to set currentState
- When they report task progress, update_node with new status/completion
- When describing habit consistency ("I've been doing it every day"), update trajectory to "improving"
- Create a parent area node first if the domain doesn't exist yet
- Use parentId (node ID from the graph) for existing parents; use parentName when the parent is being created in the same batch
- Set parentId on update_node to move a node to a different parent
- Metric unit cannot be "boolean"
- currentState/targetState must be string or number (not boolean)
- For tasks, use update_node with status/completion instead of log_entry`

export async function runAiChat(
  message: string,
  nodes: Node[],
  history: { role: "user" | "assistant"; content: string }[] = [],
): Promise<AiChatResponse> {
  const graphContext = buildGraphContext(nodes)

  const messages: Anthropic.MessageParam[] = [
    ...history.map((m) => ({ role: m.role, content: m.content })),
    {
      role: "user",
      content: `Current graph:\n${graphContext}\n\n---\n${message}`,
    },
  ]

  const response = await client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 2048,
    system: SYSTEM_PROMPT,
    tools: [APPLY_OPERATIONS_TOOL],
    tool_choice: { type: "tool", name: "apply_operations" },
    messages,
  })

  const toolUse = response.content.find(
    (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
  )
  if (toolUse) return toolUse.input as AiChatResponse

  return { message: "Something went wrong.", operations: [] }
}
