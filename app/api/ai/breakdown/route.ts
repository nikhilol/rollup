import { NextResponse } from "next/server"
import Anthropic from "@anthropic-ai/sdk"
import type { Node } from "@/lib/types"

const client = new Anthropic()

export interface BreakdownNode {
  name: string
  description: string
  kind: "area" | "habit" | "metric" | "task"
  unit?: string
  targetFrequency?: number
  frequencyPeriod?: "day" | "week" | "month"
}

export interface BreakdownResponse {
  nodes: BreakdownNode[]
}

const BREAKDOWN_TOOL: Anthropic.Tool = {
  name: "suggest_breakdown",
  description: "Suggest child nodes that break down the given node into concrete sub-goals or actions.",
  input_schema: {
    type: "object",
    properties: {
      nodes: {
        type: "array",
        minItems: 3,
        maxItems: 5,
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            description: { type: "string" },
            kind: { type: "string", enum: ["area", "habit", "metric", "task"] },
            unit: { type: "string", enum: ["boolean", "%", "minutes", "hours", "days", "custom"] },
            targetFrequency: { type: "number" },
            frequencyPeriod: { type: "string", enum: ["day", "week", "month"] },
          },
          required: ["name", "description", "kind"],
        },
      },
    },
    required: ["nodes"],
  },
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  if (!body?.node) {
    return NextResponse.json({ error: "node required" }, { status: 400 })
  }

  const node = body.node as Node

  const prompt = `Break down the following goal into 3–5 concrete, actionable child nodes.

Node: "${node.name}"
Kind: ${node.kind}
${node.description ? `Description: ${node.description}` : ""}
${node.targetState ? `Target: ${node.targetState}` : ""}

Node kind guide:
- "habit" — a recurring action (daily/weekly/monthly)
- "task" — a one-off milestone with a clear done state
- "metric" — a number to track over time (e.g. score, weight, pace, rating)
- "area" — a sub-grouping when the goal is broad enough to need sub-categories

Quality rules — every child must pass all of these:
1. SPECIFIC: the name must describe the exact action or thing measured, not a vague intent.
   Bad: "Read more", "Improve focus", "Stay consistent"
   Good: "Read 20 pages/night", "25-min deep work blocks", "Weekly review session"
2. MEASURABLE: either a habit with a concrete schedule baked into the name, or a metric node.
   If the parent is outcome-oriented (e.g. "get fit", "learn Spanish"), include at least one metric node to track whether the habits are working.
3. COVERAGE: the children together should cover the parent from distinct angles — don't generate 4 near-identical habits. Mix actions, tracking, and milestones where it makes sense.
4. DESCRIPTIONS: one sentence stating how this child drives the parent goal AND what success looks like (e.g. "Builds daily reading momentum, measured by pages per night tracking upward over 4 weeks").

For every habit node you MUST set:
- unit: "boolean" for yes/no habits, "minutes"/"hours" for time-based, "%" for percentage, "custom" for anything else
- targetFrequency: how many times per period (e.g. 1, 3, 5)
- frequencyPeriod: "day", "week", or "month" — infer from the name ("weekly" → "week", "daily" → "day")

Examples:
- "Review main ideas weekly" → unit:"boolean", targetFrequency:1, frequencyPeriod:"week"
- "25-min deep work blocks" → unit:"minutes", targetFrequency:1, frequencyPeriod:"day"
- "Run 3x per week" → unit:"boolean", targetFrequency:3, frequencyPeriod:"week"
- "Weekly review session" → unit:"boolean", targetFrequency:1, frequencyPeriod:"week"`

  const response = await client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 1024,
    tools: [BREAKDOWN_TOOL],
    tool_choice: { type: "tool", name: "suggest_breakdown" },
    messages: [{ role: "user", content: prompt }],
  })

  const toolUse = response.content.find(
    (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
  )
  if (!toolUse) {
    return NextResponse.json({ error: "AI did not respond" }, { status: 500 })
  }

  return NextResponse.json(toolUse.input as BreakdownResponse)
}
