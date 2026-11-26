import { describe, expect, it, vi } from "vitest";
import { askAssistant, type AskDeps } from "./ask";
import { createGemini, GeminiError, type GeminiContent, type GeminiRequest } from "./gemini";
import { usesOnlyKnownNumbers } from "./phrase";
import { bestSellingOption } from "../orders/stats";
import { makeTestDb } from "../../mocks/testing/testDb";
import { menu } from "../../mocks/data/menu";
import { itemA } from "../../mocks/data/acceptanceItems";
import type { StoredOrder } from "../../types/orders";

/**
 * A fake Gemini: on the first request it calls `tool` (or nothing); on the
 * second it reads the functionResponse and writes a sentence from it, like
 * the real model is told to.
 */
const fakeGemini = (tool: string | null, phrase: (result: Record<string, unknown>) => string) => {
  const requests: GeminiRequest[] = [];
  const generate = vi.fn(async (request: GeminiRequest): Promise<GeminiContent> => {
    requests.push(request);
    const response = request.contents.at(-1)?.parts[0]?.functionResponse;
    if (response) return { role: "model", parts: [{ text: phrase(response.response.result as Record<string, unknown>) }] };
    if (tool === null) return { role: "model", parts: [{ text: "Your best customer is Rahim Uddin, with 12 orders." }] };
    return { role: "model", parts: [{ functionCall: { name: tool, args: {} } }] };
  });
  return { generate, requests };
};

const depsFor = (db: ReturnType<typeof makeTestDb>["db"], generate: AskDeps["generate"]): AskDeps => ({
  generate,
  loadOrders: async () => db.listOrders().body.orders as StoredOrder[],
  menu,
  now: Date.parse("2026-11-26T09:00:00+06:00"),
});

describe("Sales assistant (Gemini mocked)", () => {
  it("TC-18 the bot's order count before and after one checkout differs by exactly 1", async () => {
    const { db } = makeTestDb();
    const gemini = fakeGemini("countOrders", (r) => `There are **${r.count} orders**.`);
    const deps = depsFor(db, gemini.generate);

    const before = await askAssistant("How many orders are there?", deps);
    db.addLine("k", itemA, 1);
    db.checkout("pay", "cash", null, null);
    const after = await askAssistant("How many orders are there?", deps);

    expect(before.kind === "answer" && before.result.count).toBe(6);
    expect(after.kind === "answer" && after.result.count).toBe(7);
    expect(after.text).toBe("There are **7 orders**.");
  });

  it("TC-19 the bot's best seller is exactly bestSellingOption()", async () => {
    const { db } = makeTestDb();
    const gemini = fakeGemini("bestSellingOption", (r) => `Best seller: **${r.option}**, **${r.units} units**.`);
    const reply = await askAssistant("What sells best?", depsFor(db, gemini.generate));
    const expected = bestSellingOption(db.listOrders().body.orders as StoredOrder[]);

    expect(reply.kind).toBe("answer");
    if (reply.kind !== "answer") return;
    expect(reply.call.name).toBe("bestSellingOption");
    expect(reply.result).toMatchObject({ optionId: expected?.optionId, units: expected?.units });
    expect(reply.text).toBe("Best seller: **Fried**, **10 units**.");
  });

  it("TC-20 'best customer' → can't-know answer, no invented name", async () => {
    const { db } = makeTestDb();
    const gemini = fakeGemini(null, () => "");
    const reply = await askAssistant("Who is our best customer?", depsFor(db, gemini.generate));

    expect(reply.kind).toBe("notInData");
    expect(reply.text).toContain("doesn't contain that");
    expect(reply.text).toContain("I can answer:");
    expect(reply.text).not.toContain("Rahim"); // the model's made-up text is never shown
  });

  it("sends the result back as a functionResponse and never sends raw orders to the model", async () => {
    const { db } = makeTestDb();
    const gemini = fakeGemini("totalRevenue", (r) => `Revenue is **${r.revenueBdt} BDT**.`);
    await askAssistant("Total revenue?", depsFor(db, gemini.generate));

    const second = gemini.requests[1];
    expect(second.contents.at(-1)?.parts[0].functionResponse?.name).toBe("totalRevenue");
    const everythingSent = JSON.stringify(gemini.requests);
    expect(everythingSent).not.toContain("ORD-1001"); // no order data, only the tool result
    expect(everythingSent).toContain("4,995");
  });

  it("replaces a sentence with an invented number by a fixed sentence from the result", async () => {
    const { db } = makeTestDb();
    const gemini = fakeGemini("totalRevenue", () => "Revenue is about **5,000 BDT**.");
    const reply = await askAssistant("Total revenue?", depsFor(db, gemini.generate));
    expect(reply.kind === "answer" && reply.checked).toBe(false);
    expect(reply.text).toBe("Total revenue is **4,995 BDT** across **6 orders**.");
    expect(usesOnlyKnownNumbers("Revenue is **4,995 BDT**.", { revenueBdt: "4,995" }, "?")).toBe(true);
  });
});

describe("Gemini errors (F6)", () => {
  const request: GeminiRequest = { contents: [{ role: "user", parts: [{ text: "hi" }] }] };
  const respond = (status: number) => vi.fn(async () => new Response("{}", { status }));

  it("missing key", async () => {
    await expect(createGemini(undefined, ["m"])(request)).rejects.toMatchObject({ kind: "missing_key" });
  });

  it.each([400, 403])("invalid key (%i)", async (status) => {
    await expect(createGemini("k", ["m"], respond(status))(request)).rejects.toMatchObject({ kind: "invalid_key" });
  });

  it("quota (429) on every model", async () => {
    await expect(createGemini("k", ["a", "b"], respond(429))(request)).rejects.toMatchObject({ kind: "quota" });
  });

  it("network error", async () => {
    const offline = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const error = await createGemini("k", ["m"], offline)(request).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GeminiError);
    expect(error).toMatchObject({ kind: "network" });
  });

  it.each([503, 429])("a model answering %i falls through to the next model", async (status) => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text: "ok" }] } }] })),
      );
    const content = await createGemini("k", ["busy", "lite"], fetchImpl)(request);
    expect(content.parts[0].text).toBe("ok");
    expect(fetchImpl.mock.calls[1][0]).toContain("/lite:generateContent");
  });
});
