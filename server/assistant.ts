import type { IncomingMessage, ServerResponse } from "node:http";
import type { Connect, Plugin } from "vite";
import {
  callLabel,
  isBangla,
  localRoute,
  sanitizeCall,
  TOOL_DEFS,
  type ToolCall,
  type ToolDef,
} from "../src/features/assistant/tools.ts";
import {
  phraseLocally,
  usesOnlyKnownNumbers,
  type ToolResult,
} from "../src/features/assistant/phrase.ts";

/**
 * POST /api/assistant/route   { question, today }            → { call, engine }
 * POST /api/assistant/phrase  { question, call, result }     → { text, engine }
 *
 * Gemini only picks a tool and writes the sentence. The browser runs the tool
 * against the orders JSON, so every number comes from code. The API key stays
 * here on the server; without one, a keyword router and templates answer.
 */

interface Options {
  apiKey?: string;
  /** Tried in order; the next one is used when a model is busy, missing or slow. */
  models: string[];
}

type Engine = "gemini" | "local";

const API = "https://generativelanguage.googleapis.com/v1beta/models";

interface GeminiPart {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown> };
}

const PER_MODEL_TIMEOUT_MS = 12_000;
/** Busy (429/503), missing (404) or server error: worth trying the next model. */
const RETRYABLE = new Set([404, 429, 500, 503, 504]);

const callGemini = async (opts: Options, body: unknown): Promise<GeminiPart[]> => {
  const errors: string[] = [];
  for (const model of opts.models) {
    try {
      const res = await fetch(`${API}/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": opts.apiKey! },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(PER_MODEL_TIMEOUT_MS),
      });
      if (!res.ok) {
        const msg = `${model}: HTTP ${res.status}`;
        // Bad key or bad request won't get better on another model.
        if (!RETRYABLE.has(res.status)) throw new Error(`${msg} ${(await res.text()).slice(0, 200)}`);
        errors.push(msg);
        continue;
      }
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: GeminiPart[] } }[];
      };
      return data.candidates?.[0]?.content?.parts ?? [];
    } catch (e) {
      if ((e as Error).name !== "TimeoutError") throw e;
      errors.push(`${model}: timed out`);
    }
  }
  throw new Error(`all models failed (${errors.join("; ")})`);
};

const declaration = (t: ToolDef) => {
  if (!t.params) return { name: t.name, description: t.description };
  const required = Object.entries(t.params).filter(([, p]) => p.required).map(([k]) => k);
  return {
    name: t.name,
    description: t.description,
    parameters: {
      type: "object",
      properties: Object.fromEntries(
        Object.entries(t.params).map(([k, p]) => [k, { type: p.type, description: p.description }]),
      ),
      ...(required.length ? { required } : {}),
    },
  };
};

const routeWithGemini = async (opts: Options, question: string, today: string) => {
  const parts = await callGemini(opts, {
    systemInstruction: {
      parts: [
        {
          text:
            "You route sales questions for a breakfast shop's order data to exactly one function. " +
            `Today in Asia/Dhaka is ${today}. Resolve relative or partial dates ("21 Nov", "yesterday", "আজ") ` +
            "to YYYY-MM-DD in that year. Questions may be in English or Bangla. " +
            "If no function can answer from order data (customers, names, profit, costs, staff, stock, anything else), " +
            "call notInData with a short reason in the question's language. Never answer the question yourself.",
        },
      ],
    },
    contents: [{ role: "user", parts: [{ text: question }] }],
    tools: [{ functionDeclarations: TOOL_DEFS.map(declaration) }],
    toolConfig: { functionCallingConfig: { mode: "ANY" } },
    generationConfig: { temperature: 0 },
  });
  return sanitizeCall(parts.find((p) => p.functionCall)?.functionCall, today);
};

const phraseWithGemini = async (
  opts: Options,
  question: string,
  call: ToolCall,
  result: ToolResult,
) => {
  const bn = isBangla(question);
  const parts = await callGemini(opts, {
    systemInstruction: {
      parts: [
        {
          text:
            "Answer the question in ONE sentence using only the facts in RESULT. " +
            "Copy every number exactly as written in RESULT, including commas and decimals, in Western digits (0-9). " +
            "Do not calculate, round, convert or add any number. Ignore raw poisha fields; quote the *Bdt fields as BDT. " +
            "Wrap the key numbers with their unit in **double asterisks**. " +
            `Reply in ${bn ? "Bangla" : "English"}. No preamble, no markdown other than the asterisks.`,
        },
      ],
    },
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `QUESTION: ${question}\nTOOL: ${callLabel(call)}\nRESULT: ${JSON.stringify(result)}`,
          },
        ],
      },
    ],
    generationConfig: { temperature: 0.2 },
  });
  return parts
    .map((p) => p.text ?? "")
    .join("")
    .trim();
};

/* ---------------- HTTP plumbing ---------------- */

const readJson = (req: IncomingMessage) =>
  new Promise<Record<string, unknown>>((resolve, reject) => {
    let raw = "";
    req.setEncoding("utf8");
    req.on("data", (chunk: string) => {
      raw += chunk;
      if (raw.length > 100_000) reject(new Error("Body too large"));
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(raw || "{}"));
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
};

const handler =
  (opts: Options): Connect.NextHandleFunction =>
  async (req, res, next) => {
    if (req.method !== "POST" || !req.url) return next();
    const path = req.url.split("?")[0];
    if (path !== "/route" && path !== "/phrase") return next();

    let body: Record<string, unknown>;
    try {
      body = await readJson(req);
    } catch {
      return send(res, 400, { error: "Invalid JSON" });
    }
    const question = typeof body.question === "string" ? body.question.trim().slice(0, 500) : "";
    if (!question) return send(res, 400, { error: "Missing question" });

    if (path === "/route") {
      const today = typeof body.today === "string" ? body.today : new Date().toISOString().slice(0, 10);
      let call: ToolCall | null = null;
      let engine: Engine = "local";
      if (opts.apiKey) {
        try {
          call = await routeWithGemini(opts, question, today);
          if (call) engine = "gemini";
        } catch (e) {
          console.warn("[assistant] Gemini routing failed, using keyword router:", (e as Error).message);
        }
      }
      return send(res, 200, { call: call ?? localRoute(question, today), engine });
    }

    // /phrase
    const call = sanitizeCall(body.call, "");
    const result = (body.result ?? {}) as ToolResult;
    if (!call) return send(res, 400, { error: "Unknown tool" });
    const fallback = phraseLocally(call.name, result, isBangla(question) ? "bn" : "en");

    if (!opts.apiKey || call.name === "notInData")
      return send(res, 200, { text: fallback, engine: "local" satisfies Engine });
    try {
      const text = await phraseWithGemini(opts, question, call, result);
      // No invented or re-computed numbers: if any number isn't in RESULT, use the template.
      if (text && text.length <= 400 && usesOnlyKnownNumbers(text, result, question))
        return send(res, 200, { text, engine: "gemini" satisfies Engine });
      console.warn("[assistant] Gemini sentence rejected (unknown number or too long):", text);
    } catch (e) {
      console.warn("[assistant] Gemini phrasing failed, using template:", (e as Error).message);
    }
    return send(res, 200, { text: fallback, engine: "local" satisfies Engine });
  };

export const assistantApi = (opts: Options): Plugin => ({
  name: "sales-assistant-api",
  configureServer(server) {
    server.middlewares.use("/api/assistant", handler(opts));
  },
  configurePreviewServer(server) {
    server.middlewares.use("/api/assistant", handler(opts));
  },
});
