import type { Menu } from "../../types/menu";
import type { StoredOrder } from "../../types/orders";
import { zonedDate } from "../engine/time";
import type { GeminiContent, GeminiPart, GenerateContent } from "./gemini";
import { phraseFromResult, usesOnlyKnownNumbers } from "./phrase";
import {
  CAPABILITIES,
  FUNCTION_DECLARATIONS,
  isToolName,
  runTool,
  type ToolCall,
  type ToolResult,
} from "./tools";

/**
 * One question → one answer, via Gemini function calling:
 *   1. send the question + tool declarations; the model picks ONE tool
 *   2. our code runs it on the latest orders (read now, so new checkouts count)
 *   3. send the result back as a functionResponse; the model writes one sentence
 * The raw orders never go to the model. If no tool fits, we answer "not in the
 * data" ourselves and never show what the model wrote (no invented names).
 */

export type AssistantReply =
  | { kind: "answer"; text: string; call: ToolCall; result: ToolResult; checked: boolean }
  | { kind: "notInData"; text: string };

export interface AskDeps {
  generate: GenerateContent;
  /** Fetch the orders at call time (the Orders API). */
  loadOrders: () => Promise<StoredOrder[]>;
  menu: Menu;
  /** Server "now", for resolving "today" in the shop's zone. */
  now: number;
  /** Progress for the typing caption. */
  onStage?: (stage: { kind: "picking" } | { kind: "running"; tool: string }) => void;
}

/** Rules for the model: pick a tool, never invent numbers or names, answer in the user's language. */
const systemInstruction = (menu: Menu, now: number) => ({
  parts: [
    {
      text: [
        "You answer sales questions about a breakfast shop's orders.",
        "Always call exactly one of the provided functions to get data; never answer from memory.",
        "Never invent numbers, names, customers or facts. Use only numbers returned by the function, copied exactly as written (Western digits, same commas and decimals).",
        "Orders contain no customer, name, profit, cost or staff data. If no function fits, do not call any function.",
        `Today is ${zonedDate(now, menu.timeZone)} in ${menu.timeZone}; resolve dates like "today" or "21 Nov" to YYYY-MM-DD.`,
        "After the function result arrives, reply with one short sentence in the language of the question. Wrap key numbers with their unit in **double asterisks**.",
      ].join(" "),
    },
  ],
});

/** The reply when no tool fits: say what's missing and list what we can answer. Never a guess. */
export const notInDataReply = (): AssistantReply => ({
  kind: "notInData",
  text: `The orders data doesn't contain that — orders have no customer names, profit or staff details. I can answer: ${CAPABILITIES.join(", ")}.`,
});

/** First function call in the model's reply, if any. */
const functionCallIn = (content: GeminiContent): GeminiPart["functionCall"] | undefined =>
  content.parts.find((p) => p.functionCall)?.functionCall;

/** Turn the model's call into a ToolCall with string args, or null if it isn't one of ours. */
const toToolCall = (raw: NonNullable<GeminiPart["functionCall"]>): ToolCall | null => {
  if (!isToolName(raw.name)) return null;
  const args: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw.args ?? {})) {
    if (typeof value === "string") args[key] = value;
  }
  return { name: raw.name, args };
};

/** All text parts of a reply joined. */
const textOf = (content: GeminiContent): string =>
  content.parts
    .map((p) => p.text ?? "")
    .join("")
    .trim();

/** Ask one question. Throws GeminiError (missing key, invalid key, quota, network) for the UI to show. */
export async function askAssistant(question: string, deps: AskDeps): Promise<AssistantReply> {
  const tools = [{ functionDeclarations: FUNCTION_DECLARATIONS }];
  const system = systemInstruction(deps.menu, deps.now);
  const userTurn: GeminiContent = { role: "user", parts: [{ text: question }] };

  // 1. The model picks a tool (or none).
  deps.onStage?.({ kind: "picking" });
  const first = await deps.generate({
    systemInstruction: system,
    contents: [userTurn],
    tools,
    toolConfig: { functionCallingConfig: { mode: "AUTO" } },
    generationConfig: { temperature: 0 },
  });
  const rawCall = functionCallIn(first);
  const call = rawCall ? toToolCall(rawCall) : null;
  if (!call) return notInDataReply();

  // 2. Our code runs it on the latest orders.
  deps.onStage?.({ kind: "running", tool: call.name });
  const orders = await deps.loadOrders();
  const result = runTool(call, orders, deps.menu);

  // 3. The result goes back as a functionResponse; the model only phrases it.
  const second = await deps.generate({
    systemInstruction: system,
    contents: [
      userTurn,
      first, // the model's own turn, unchanged (keeps any thought signature)
      { role: "user", parts: [{ functionResponse: { name: call.name, response: { result } } }] },
    ],
    tools,
    toolConfig: { functionCallingConfig: { mode: "NONE" } },
    generationConfig: { temperature: 0.2 },
  });

  const sentence = textOf(second);
  const trusted = sentence !== "" && usesOnlyKnownNumbers(sentence, result, question);
  return {
    kind: "answer",
    text: trusted ? sentence : phraseFromResult(call, result),
    call,
    result,
    checked: trusted,
  };
}
