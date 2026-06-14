import { z } from "zod"

const nodeStateSchema = z.union([
  z.number(),
  z.string(),
  z.record(z.string(), z.union([z.number(), z.string(), z.boolean(), z.null()])),
])

const trajectorySchema = z.enum(["improving", "stagnating", "declining", "unknown"])
const nodeKindSchema = z.enum(["area", "habit", "metric", "task"])
const habitUnitSchema = z.enum(["boolean", "%", "minutes", "hours", "days", "custom"])
const frequencyPeriodSchema = z.enum(["day", "week", "month"])
const taskStatusSchema = z.enum(["not_started", "in_progress", "complete", "cancelled"])

const resourceConsumptionSchema = z.object({
  timeHoursPerWeek: z.number().min(0).optional(),
  energyLevel: z.enum(["low", "medium", "high"]).optional(),
  money: z.number().optional(),
})

export const createNodeSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  currentState: nodeStateSchema.optional(),
  targetState: nodeStateSchema.optional(),
  weight: z.number().min(0).optional(),
  trajectory: trajectorySchema.optional(),
  resourceConsumption: resourceConsumptionSchema.optional(),
  parentId: z.string().nullable().optional(),
  dependencyIds: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  posX: z.number().optional(),
  posY: z.number().optional(),
  kind: nodeKindSchema.optional(),
  unit: habitUnitSchema.optional(),
  customUnit: z.string().optional(),
  targetFrequency: z.number().min(1).optional(),
  frequencyPeriod: frequencyPeriodSchema.optional(),
  startValue: z.number().optional(),
  targetValue: z.number().optional(),
  status: taskStatusSchema.optional(),
  completion: z.number().min(0).max(100).optional(),
  deadline: z.string().optional(),
})

export const updateNodeSchema = createNodeSchema.partial()

export const createEntrySchema = z.object({
  nodeId: z.string().min(1),
  value: z.union([z.string(), z.number(), z.boolean()]),
  note: z.string().optional(),
})

export type ValidationResult<T> =
  | { success: true; data: T }
  | { success: false; error: string }

export function validate<T>(
  schema: z.ZodSchema<T>,
  input: unknown
): ValidationResult<T> {
  const result = schema.safeParse(input)
  if (result.success) return { success: true, data: result.data }
  return { success: false, error: result.error.issues.map((i) => i.message).join(", ") }
}
