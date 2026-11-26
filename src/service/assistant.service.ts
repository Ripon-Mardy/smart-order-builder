import type { ToolResult } from "../features/assistant/phrase";
import type { ToolCall } from "../features/assistant/tools";

export type Engine = "gemini" | "local";

const post = async <T>(path: string, body: unknown): Promise<T> => {
  const res = await fetch(`/api/assistant/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Assistant ${path} failed (${res.status})`);
  return res.json() as Promise<T>;
};

/** Step 1: the model (or keyword fallback) picks one tool and its args. */
export const routeQuestion = (question: string, today: string) =>
  post<{ call: ToolCall; engine: Engine }>("route", { question, today });

/** Step 3: the model (or a template) writes one sentence from the tool result. */
export const phraseAnswer = (question: string, call: ToolCall, result: ToolResult) =>
  post<{ text: string; engine: Engine }>("phrase", { question, call, result });
