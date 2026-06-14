// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react"
import { NodeEditForm } from "@/components/NodeEditForm"
import type { EnrichedNode } from "@/lib/types"

// ── Helpers ───────────────────────────────────────────────────────────

function makeNode(overrides: Partial<EnrichedNode> = {}): EnrichedNode {
  return {
    id: "n1",
    name: "Exercise",
    healthScore: 50,
    weight: 1,
    trajectory: "unknown",
    resourceConsumption: {},
    childIds: [],
    dependencyIds: [],
    dependentIds: [],
    posX: 0,
    posY: 0,
    kind: "habit",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    computedHealthScore: 50,
    computedTrajectory: "unknown",
    computedResourceConsumption: {},
    ...overrides,
  }
}

function okResponse(body = {}) {
  return Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve(body),
  } as Response)
}

function errorResponse(status: number, error: string) {
  return Promise.resolve({
    ok: false,
    status,
    json: () => Promise.resolve({ error }),
  } as Response)
}

function networkError(): ReturnType<typeof fetch> {
  return Promise.reject(new Error("Failed to fetch")) as ReturnType<typeof fetch>
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn())
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

// ── Bug 4: save failures must surface an error message ────────────────

describe("NodeEditForm — save error handling (Bug 4 regression)", () => {
  it("shows the server error message when PATCH returns 400", async () => {
    vi.mocked(fetch).mockReturnValue(errorResponse(400, "Would create a cycle"))

    render(<NodeEditForm node={makeNode()} allNodes={[]} onSave={vi.fn()} />)
    fireEvent.click(screen.getByText("Save changes"))

    await waitFor(() => {
      expect(screen.queryByText("Would create a cycle")).not.toBeNull()
    })
  })

  it("shows a generic message when PATCH returns 500 with no error body", async () => {
    vi.mocked(fetch).mockReturnValue(
      Promise.resolve({ ok: false, status: 500, json: () => Promise.reject() } as Response)
    )

    render(<NodeEditForm node={makeNode()} allNodes={[]} onSave={vi.fn()} />)
    fireEvent.click(screen.getByText("Save changes"))

    await waitFor(() => {
      expect(screen.queryByText(/Save failed \(500\)/)).not.toBeNull()
    })
  })

  it("shows a network error message when fetch throws", async () => {
    vi.mocked(fetch).mockImplementation(networkError)

    render(<NodeEditForm node={makeNode()} allNodes={[]} onSave={vi.fn()} />)
    fireEvent.click(screen.getByText("Save changes"))

    await waitFor(() => {
      expect(screen.queryByText(/Network error/)).not.toBeNull()
    })
  })

  it("does not call onSave when the server returns an error", async () => {
    vi.mocked(fetch).mockReturnValue(errorResponse(400, "Validation failed"))

    const onSave = vi.fn()
    render(<NodeEditForm node={makeNode()} allNodes={[]} onSave={onSave} />)
    fireEvent.click(screen.getByText("Save changes"))

    await waitFor(() => screen.queryByText("Validation failed"))
    expect(onSave).not.toHaveBeenCalled()
  })

  it("calls onSave when the server returns 200", async () => {
    vi.mocked(fetch).mockReturnValue(okResponse({ id: "n1" }))

    const onSave = vi.fn()
    render(<NodeEditForm node={makeNode()} allNodes={[]} onSave={onSave} />)
    fireEvent.click(screen.getByText("Save changes"))

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce())
  })
})

// ── Bug 3: delete must only call onDelete when the server confirms ────

describe("NodeEditForm — delete error handling (Bug 3 regression)", () => {
  it("does not call onDelete when DELETE returns a server error", async () => {
    vi.mocked(fetch).mockReturnValue(errorResponse(500, "Internal server error"))

    const onDelete = vi.fn()
    render(<NodeEditForm node={makeNode()} allNodes={[]} onSave={vi.fn()} onDelete={onDelete} />)

    // Click "Delete node" to show confirm button
    fireEvent.click(screen.getByText("Delete node"))
    fireEvent.click(screen.getByText("Confirm delete"))

    await waitFor(() => screen.queryByText(/Delete failed/))
    expect(onDelete).not.toHaveBeenCalled()
  })

  it("does not call onDelete when fetch throws a network error", async () => {
    vi.mocked(fetch).mockImplementation(networkError)

    const onDelete = vi.fn()
    render(<NodeEditForm node={makeNode()} allNodes={[]} onSave={vi.fn()} onDelete={onDelete} />)

    fireEvent.click(screen.getByText("Delete node"))
    fireEvent.click(screen.getByText("Confirm delete"))

    await waitFor(() => screen.queryByText(/Network error/))
    expect(onDelete).not.toHaveBeenCalled()
  })

  it("calls onDelete when DELETE returns 204", async () => {
    vi.mocked(fetch).mockReturnValue(
      Promise.resolve({ ok: true, status: 204 } as Response)
    )

    const onDelete = vi.fn()
    render(<NodeEditForm node={makeNode()} allNodes={[]} onSave={vi.fn()} onDelete={onDelete} />)

    fireEvent.click(screen.getByText("Delete node"))
    fireEvent.click(screen.getByText("Confirm delete"))

    await waitFor(() => expect(onDelete).toHaveBeenCalledOnce())
  })
})

// ── Bug 5: descendants must not appear in the parent dropdown ─────────

describe("NodeEditForm — parentOptions filtering (Bug 5 regression)", () => {
  it("does not include the node itself in parent options", () => {
    const node = makeNode({ id: "self", name: "Self" })
    render(<NodeEditForm node={node} allNodes={[node]} onSave={vi.fn()} />)

    const select = screen.getByLabelText
    const options = screen.getAllByRole("option")
    const optionValues = options.map((o) => (o as HTMLOptionElement).value)
    expect(optionValues).not.toContain("self")
  })

  it("does not include direct children in parent options", () => {
    const child = makeNode({ id: "child", name: "Child" })
    const node = makeNode({ id: "parent", name: "Parent", childIds: ["child"] })
    render(<NodeEditForm node={node} allNodes={[node, child]} onSave={vi.fn()} />)

    const options = screen.getAllByRole("option")
    const optionValues = options.map((o) => (o as HTMLOptionElement).value)
    expect(optionValues).not.toContain("child")
  })

  it("does not include grandchildren in parent options — the case that was missing before", () => {
    const grandchild = makeNode({ id: "gc", name: "Grandchild" })
    const child = makeNode({ id: "child", name: "Child", childIds: ["gc"] })
    const node = makeNode({ id: "root", name: "Root", childIds: ["child"] })

    render(<NodeEditForm node={node} allNodes={[node, child, grandchild]} onSave={vi.fn()} />)

    const options = screen.getAllByRole("option")
    const optionValues = options.map((o) => (o as HTMLOptionElement).value)
    expect(optionValues).not.toContain("gc")
  })

  it("does include unrelated nodes in parent options", () => {
    const unrelated = makeNode({ id: "other", name: "Other" })
    const node = makeNode({ id: "n", name: "Node", childIds: [] })

    render(<NodeEditForm node={node} allNodes={[node, unrelated]} onSave={vi.fn()} />)

    const options = screen.getAllByRole("option")
    const optionValues = options.map((o) => (o as HTMLOptionElement).value)
    expect(optionValues).toContain("other")
  })
})
