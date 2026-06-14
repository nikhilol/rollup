import { describe, it, expect } from "vitest"
import { createNodeSchema, updateNodeSchema, createEntrySchema, validate } from "@/lib/validation"

// ── createNodeSchema ──────────────────────────────────────────────────

describe("createNodeSchema", () => {
  it("accepts a minimal valid node (name only)", () => {
    expect(validate(createNodeSchema, { name: "Exercise" }).success).toBe(true)
  })

  it("rejects an empty name", () => {
    expect(validate(createNodeSchema, { name: "" }).success).toBe(false)
  })

  it("accepts a fully filled-out task node", () => {
    const result = validate(createNodeSchema, {
      name: "Publish post",
      kind: "task",
      description: "Write and publish a blog post",
      status: "in_progress",
      completion: 40,
      deadline: "2026-07-01",
      weight: 2,
      trajectory: "improving",
      tags: ["writing"],
      posX: 100,
      posY: 200,
    })
    expect(result.success).toBe(true)
  })

  it("accepts a fully filled-out metric node", () => {
    const result = validate(createNodeSchema, {
      name: "Revenue",
      kind: "metric",
      unit: "custom",
      customUnit: "$/mo",
      startValue: 0,
      targetValue: 10000,
      currentState: 500,
    })
    expect(result.success).toBe(true)
  })
})

// ── updateNodeSchema ──────────────────────────────────────────────────

describe("updateNodeSchema", () => {
  it("accepts an empty object (all fields optional)", () => {
    expect(validate(updateNodeSchema, {}).success).toBe(true)
  })

  it("accepts partial updates", () => {
    expect(validate(updateNodeSchema, { name: "Updated name", completion: 75 }).success).toBe(true)
  })

  it("still validates field constraints when provided", () => {
    expect(validate(updateNodeSchema, { completion: 150 }).success).toBe(false)
  })

  it("rejects an empty string name even in an update", () => {
    expect(validate(updateNodeSchema, { name: "" }).success).toBe(false)
  })

  it("accepts null parentId to unassign a parent — regression for parent-unassignment bug", () => {
    // The form sends parentId: null when the user picks '— Root (no parent) —'.
    // If the schema rejects null, the PATCH silently fails.
    const result = validate(updateNodeSchema, { parentId: null })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.parentId).toBeNull()
    }
  })
})

// ── createEntrySchema ─────────────────────────────────────────────────

describe("createEntrySchema", () => {
  it("accepts a numeric value", () => {
    expect(validate(createEntrySchema, { nodeId: "abc", value: 42 }).success).toBe(true)
  })

  it("accepts a boolean value", () => {
    expect(validate(createEntrySchema, { nodeId: "abc", value: true }).success).toBe(true)
  })

  it("rejects a missing nodeId", () => {
    expect(validate(createEntrySchema, { value: 42 }).success).toBe(false)
  })

  it("rejects a missing value", () => {
    expect(validate(createEntrySchema, { nodeId: "abc" }).success).toBe(false)
  })
})

// ── validate helper ───────────────────────────────────────────────────

describe("validate", () => {
  it("returns success:true with parsed data on valid input", () => {
    const result = validate(createNodeSchema, { name: "Test" })
    expect(result.success).toBe(true)
    if (result.success) expect(result.data.name).toBe("Test")
  })

  it("returns success:false with a non-empty error string on invalid input", () => {
    const result = validate(createNodeSchema, { name: "" })
    expect(result.success).toBe(false)
    if (!result.success) expect(result.error.length).toBeGreaterThan(0)
  })

  it("returns success:false for null input", () => {
    expect(validate(createNodeSchema, null).success).toBe(false)
  })
})
