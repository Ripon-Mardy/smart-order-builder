export interface GeminiPart {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
  thoughtSignature?: string;
}

export interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

export interface GeminiRequest {
  systemInstruction?: { parts: { text: string }[] };
  contents: GeminiContent[];
  tools?: { functionDeclarations: readonly object[] }[];
  toolConfig?: { functionCallingConfig: { mode: "AUTO" | "ANY" | "NONE" } };
  generationConfig?: { temperature?: number };
}

export type GeminiErrorKind =
  | "missing_key"
  | "invalid_key"
  | "quota"
  | "network"
  | "unavailable";

export class GeminiError extends Error {
  readonly kind: GeminiErrorKind;

  constructor(kind: GeminiErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

export type GenerateContent = (
  request: GeminiRequest,
) => Promise<GeminiContent>;

const API = "https://generativelanguage.googleapis.com/v1beta/models";

const TRY_NEXT_MODEL = new Set([404, 429, 500, 502, 503, 504]);

const errorForStatus = (status: number): GeminiError => {
  if (status === 400 || status === 401 || status === 403) {
    return new GeminiError(
      "invalid_key",
      `Gemini rejected the API key (HTTP ${status}). Check VITE_GEMINI_API_KEY in .env.local and restart the dev server.`,
    );
  }
  if (status === 429) {
    return new GeminiError(
      "quota",
      "Gemini quota reached (HTTP 429). Wait a minute and try again.",
    );
  }
  return new GeminiError(
    "unavailable",
    `Gemini returned HTTP ${status}. Try again.`,
  );
};

export const createGemini = (
  apiKey: string | undefined,
  models: string[],
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): GenerateContent => {
  return async (request) => {
    if (!apiKey) {
      throw new GeminiError(
        "missing_key",
        "Gemini API key missing. Add VITE_GEMINI_API_KEY to .env.local and restart the dev server.",
      );
    }
    let lastStatus = 0;
    for (const model of models) {
      let response: Response;
      try {
        response = await fetchImpl(
          `${API}/${encodeURIComponent(model)}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify(request),
          },
        );
      } catch {
        throw new GeminiError(
          "network",
          "Can't reach Gemini. Check your internet connection and try again.",
        );
      }
      if (response.ok) {
        const data = (await response.json()) as {
          candidates?: { content?: GeminiContent }[];
        };
        return data.candidates?.[0]?.content ?? { role: "model", parts: [] };
      }
      lastStatus = response.status;
      if (!TRY_NEXT_MODEL.has(response.status))
        throw errorForStatus(response.status);
    }
    // Every model failed; report the last reason (429 = quota on all of them).
    if (lastStatus === 429) throw errorForStatus(429);
    throw new GeminiError(
      "unavailable",
      `Gemini is busy right now (HTTP ${lastStatus}). Try again in a moment.`,
    );
  };
};

export const appGemini = (): GenerateContent =>
  createGemini(
    import.meta.env.VITE_GEMINI_API_KEY, // gemini api key
    (
      import.meta.env.VITE_GEMINI_MODEL ||
      "gemini-3.8-flash,gemini-flash-lite-latest"
    )
      .split(",")
      .map((m: string) => m.trim())
      .filter(Boolean),
  );
