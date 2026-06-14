import { describe, it, expect } from "vitest"
import {
  healthColor,
  healthLabel,
  trajectoryColor,
  trajectorySymbol,
  trajectoryLabel,
} from "@/lib/ui"

// ── healthColor ───────────────────────────────────────────────────────

describe("healthColor", () => {
  it("returns red below 34, yellow 34–66, green 67+", () => {
    expect(healthColor(0)).toBe("#f85149")
    expect(healthColor(33)).toBe("#f85149")
    expect(healthColor(34)).toBe("#d29922")
    expect(healthColor(66)).toBe("#d29922")
    expect(healthColor(67)).toBe("#3fb950")
    expect(healthColor(100)).toBe("#3fb950")
  })
})

// ── healthLabel ───────────────────────────────────────────────────────

describe("healthLabel", () => {
  it("Critical for scores below 34", () => {
    expect(healthLabel(0)).toBe("Critical")
    expect(healthLabel(33)).toBe("Critical")
  })

  it("Poor for 34–49", () => {
    expect(healthLabel(34)).toBe("Poor")
    expect(healthLabel(49)).toBe("Poor")
  })

  it("Fair for 50–66", () => {
    expect(healthLabel(50)).toBe("Fair")
    expect(healthLabel(66)).toBe("Fair")
  })

  it("Good for 67–79", () => {
    expect(healthLabel(67)).toBe("Good")
    expect(healthLabel(79)).toBe("Good")
  })

  it("Excellent for 80 and above", () => {
    expect(healthLabel(80)).toBe("Excellent")
    expect(healthLabel(100)).toBe("Excellent")
  })
})

// ── trajectory display ────────────────────────────────────────────────
// One test per trajectory value covering color, symbol, and label together.

describe("trajectory display", () => {
  it("improving", () => {
    expect(trajectoryColor("improving")).toBe("#3fb950")
    expect(trajectorySymbol("improving")).toBe("↑")
    expect(trajectoryLabel("improving")).toBe("Improving")
  })

  it("declining", () => {
    expect(trajectoryColor("declining")).toBe("#f85149")
    expect(trajectorySymbol("declining")).toBe("↓")
    expect(trajectoryLabel("declining")).toBe("Declining")
  })

  it("stagnating", () => {
    expect(trajectoryColor("stagnating")).toBe("#d29922")
    expect(trajectorySymbol("stagnating")).toBe("→")
    expect(trajectoryLabel("stagnating")).toBe("Stagnating")
  })

  it("unknown", () => {
    expect(trajectoryColor("unknown")).toBe("#6e7681")
    expect(trajectorySymbol("unknown")).toBe("?")
    expect(trajectoryLabel("unknown")).toBe("Unknown")
  })
})
