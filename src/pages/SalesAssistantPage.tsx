import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { ArrowRight, LoaderCircle, TriangleAlert } from "lucide-react";
import type { StoredOrder } from "../types/orders";
import type { CouponDiscount } from "../types/promotions";
import { zonedDate } from "../features/engine/time";
import { serverNow, useServerNow } from "../features/cart/serverClock";
import { askAssistant } from "../features/assistant/ask";
import { appGemini, GeminiError } from "../features/assistant/gemini";
import {
  callLabel,
  type ToolCall,
  type ToolResult,
} from "../features/assistant/tools";
import { getOrders } from "../service/orders.service";
import { useMenu } from "../hooks/useMenu";
import { FOCUS, JsonCode } from "../components/orders/OrderDetail";

/* ---------------- types ---------------- */

type Message =
  | { id: number; role: "user"; text: string }
  | {
      id: number;
      role: "assistant";
      kind: "answer";
      text: string;
      call: ToolCall;
      result: ToolResult;
      checked: boolean;
    }
  | { id: number; role: "assistant"; kind: "notInData"; text: string }
  | {
      id: number;
      role: "assistant";
      kind: "error";
      question: string;
      message: string;
    };

type NewMessage = Message extends infer M
  ? M extends Message
    ? Omit<M, "id">
    : never
  : never;

type Pending =
  | { question: string; stage: "routing" }
  | { question: string; stage: "running"; tool: string };

type DataStatus =
  | { state: "loading" }
  | { state: "live"; count: number }
  | { state: "offline" };

const POLL_MS = 15_000;

const questionsFor = (today: string, couponCode: string) => [
  {
    title: "How many orders?",
    tool: "countOrders",
    question: "How many orders are there?",
  },
  {
    title: "Total revenue",
    tool: "totalRevenue",
    question: "What is the total revenue?",
  },
  {
    title: "Best-selling option",
    tool: "bestSellingOption",
    question: "What is the best-selling option?",
  },
  {
    title: "Revenue by payment method",
    tool: "revenueByPaymentMethod",
    question: "What is the revenue by payment method?",
  },
  {
    title: "Average order value",
    tool: "averageOrderValue",
    question: "What is the average order value?",
  },
  {
    title: "Orders that got the coupon",
    tool: "couponUsage",
    question: `How many orders got the ${couponCode} coupon applied?`,
  },
  {
    title: `Orders on ${today}`,
    tool: "ordersOnDate(date)",
    question: `How many orders were there on ${today}?`,
  },
];

/* ---------------- small pieces ---------------- */

const RichText = ({ text }: { text: string }) => (
  <>
    {text.split(/\*\*(.+?)\*\*/g).map((part, i) =>
      i % 2 ? (
        <strong key={i} className="font-semibold tabular-nums">
          {part}
        </strong>
      ) : (
        part
      ),
    )}
  </>
);

const StatusPill = ({ status }: { status: DataStatus }) => {
  const tone =
    status.state === "live"
      ? "border-[#BFE5CB] bg-[#E7F6EC] text-[#1E7B3C]"
      : status.state === "offline"
        ? "border-[#F5CACA] bg-[#FDECEC] text-[#B42318]"
        : "border-[#E0DED9] bg-[#F0EFEC] text-[#6B6B6B]";
  return (
    <span
      aria-live="polite"
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.75 text-[11px] font-semibold whitespace-nowrap ${tone}`}
    >
      {status.state === "live" ? (
        <>
          <span
            className="live-pulse size-1.5 rounded-full bg-[#1E7B3C]"
            aria-hidden="true"
          />
          <span>
            Reading <span className="tabular-nums">{status.count}</span> orders
            · live
          </span>
        </>
      ) : status.state === "offline" ? (
        <>
          <span
            className="size-1.5 rounded-full bg-[#B42318]"
            aria-hidden="true"
          />
          Data unavailable
        </>
      ) : (
        <>
          <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
          Loading orders…
        </>
      )}
    </span>
  );
};

const AssistantShell = ({
  children,
  accent,
}: {
  children: ReactNode;
  accent?: "amber";
}) => (
  <div className="flex justify-start">
    <div
      className={`max-w-[80%] rounded-[14px_14px_14px_4px] border border-[#E8E6E1] bg-white px-3.5 py-3 text-[13.5px] leading-normal text-[#1F1F1F] ${
        accent === "amber" ? "border-l-[3px] border-l-[#D9A441]" : ""
      }`}
    >
      {children}
    </div>
  </div>
);

const ToolRow = ({
  call,
  result,
  checked,
}: {
  call: ToolCall;
  result: ToolResult;
  checked: boolean;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md border border-[#E5E3DE] bg-[#F0EFEC] px-1.5 py-0.5 font-mono text-[10.5px] text-[#6B6B6B]">
          ƒ {callLabel(call)}
        </span>
        {!checked && (
          <span
            className="text-[10.5px] text-[#8A8A8A]"
            title="Gemini's sentence used a number that isn't in the tool result, so a fixed sentence built from the result is shown instead."
          >
            fixed sentence
          </span>
        )}
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className={`cursor-pointer rounded text-[11px] font-semibold text-[#6B6B6B] underline-offset-2 hover:text-[#1F1F1F] hover:underline ${FOCUS}`}
        >
          {open ? "Hide data" : "Show data"}
        </button>
      </div>
      {open && (
        <div className="mt-2">
          <JsonCode
            json={JSON.stringify(result, null, 2)}
            label={`Result of ${call.name}`}
            maxHeight={180}
          />
        </div>
      )}
    </div>
  );
};

const MessageView = ({
  m,
  onRetry,
}: {
  m: Message;
  onRetry: (q: string) => void;
}) => {
  if (m.role === "user")
    return (
      <div className="flex justify-end">
        <p className="m-0 max-w-[75%] rounded-[14px_14px_4px_14px] bg-[#24201D] px-3.5 py-2.5 text-[13.5px] leading-normal wrap-break-word whitespace-pre-wrap text-white">
          {m.text}
        </p>
      </div>
    );
  if (m.kind === "error")
    return (
      <div className="flex justify-start">
        <p className="m-0 rounded-[14px_14px_14px_4px] border border-[#F5CACA] bg-[#FDECEC] px-3.5 py-2.5 text-[13px] text-[#B42318]">
          {m.message}{" "}
          <button
            type="button"
            onClick={() => onRetry(m.question)}
            className={`cursor-pointer rounded font-semibold underline underline-offset-2 ${FOCUS}`}
          >
            Retry
          </button>
        </p>
      </div>
    );
  return (
    <AssistantShell accent={m.kind === "notInData" ? "amber" : undefined}>
      <p className="m-0 flex gap-2">
        {m.kind === "notInData" && (
          <TriangleAlert
            className="mt-0.5 size-4 shrink-0 text-[#9A5B12]"
            aria-label="Not in the data"
          />
        )}
        <span>
          <RichText text={m.text} />
        </span>
      </p>
      {m.kind === "answer" && (
        <ToolRow call={m.call} result={m.result} checked={m.checked} />
      )}
    </AssistantShell>
  );
};

const TypingBubble = ({ pending }: { pending: Pending }) => (
  <AssistantShell>
    <span className="flex items-center gap-2.5">
      <span className="flex gap-1" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="typing-dot size-1.5 rounded-full bg-[#8A8A8A]"
            style={{ animationDelay: `${i * 0.15}s` }}
          />
        ))}
      </span>
      <span className="text-[12px] text-[#6B6B6B]">
        {pending.stage === "routing" ? (
          "Picking a tool…"
        ) : (
          <>
            Running{" "}
            <span className="font-mono text-[11.5px]">{pending.tool}</span>…
          </>
        )}
      </span>
    </span>
  </AssistantShell>
);

const useNarrow = () =>
  useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(max-width: 479px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(max-width: 479px)").matches,
  );

/* ---------------- page ---------------- */

const SalesAssistantPage = () => {
  const { menu, promotions } = useMenu();
  const now = useServerNow(60_000);
  const today = menu ? zonedDate(now, menu.timeZone) : "";
  const couponCode =
    promotions?.cartDiscounts.find(
      (d): d is CouponDiscount => d.type === "coupon",
    )?.code ?? "coupon";
  const questions = questionsFor(today, couponCode);

  const [status, setStatus] = useState<DataStatus>({ state: "loading" });
  const [messages, setMessages] = useState<Message[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [draft, setDraft] = useState("");
  const nextId = useRef(1);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const loadOrders = useCallback(async (): Promise<StoredOrder[]> => {
    try {
      const orders = await getOrders();
      setStatus({ state: "live", count: orders.length });
      return orders;
    } catch (e) {
      setStatus({ state: "offline" });
      throw e;
    }
  }, []);

  useEffect(() => {
    const refresh = () => void loadOrders().catch(() => {});
    refresh();
    const t = setInterval(refresh, POLL_MS);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", refresh);
    };
  }, [loadOrders]);

  // Keep the newest message in view.
  useLayoutEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, pending]);

  const push = (m: NewMessage) =>
    setMessages((prev) => [...prev, { ...m, id: nextId.current++ } as Message]);

  const ask = async (raw: string, { retry = false } = {}) => {
    const question = raw.trim();
    if (!question || pending) return;
    if (retry)
      setMessages((prev) =>
        prev.filter(
          (m) =>
            !(
              m.role === "assistant" &&
              m.kind === "error" &&
              m.question === question
            ),
        ),
      );
    else push({ role: "user", text: question });
    setDraft("");
    setPending({ question, stage: "routing" });

    try {
      if (!menu) throw new Error("Menu not loaded yet");
      const reply = await askAssistant(question, {
        generate: appGemini(),
        loadOrders,
        menu,
        now: serverNow(),
        onStage: (stage) =>
          setPending(
            stage.kind === "picking"
              ? { question, stage: "routing" }
              : { question, stage: "running", tool: stage.tool },
          ),
      });
      push({ role: "assistant", ...reply });
    } catch (error) {
      const message =
        error instanceof GeminiError
          ? error.message
          : "Something went wrong. Try again.";
      push({ role: "assistant", kind: "error", question, message });
    } finally {
      setPending(null);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void ask(draft);
  };

  const onInputKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void ask(draft);
    }
  };

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
    el.style.overflowY = el.scrollHeight > 120 ? "auto" : "hidden";
  }, [draft]);

  const busy = !!pending;
  const narrow = useNarrow();
  const canSend = !!draft.trim() && !busy;

  return (
    <main className="font-bn-fallback min-h-screen bg-[#F7F6F4]">
      <div className="mx-auto grid max-w-275 grid-cols-1 gap-4 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_216px] lg:items-start">
        {/* chat */}
        <section
          aria-labelledby="assistant-title"
          className="flex h-[calc(100dvh-150px)] min-h-130 flex-col overflow-hidden rounded-[14px] border border-[#E8E6E1] bg-white lg:h-[calc(100dvh-120px)]"
        >
          <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEECE8] px-4 py-3.5">
            <div className="min-w-0">
              <h1
                id="assistant-title"
                className="m-0 text-[15px] font-bold text-[#1F1F1F]"
              >
                Sales assistant
              </h1>
              <p className="m-0 mt-0.5 text-[12px] text-[#6B6B6B]">
                Numbers come from our code. Gemini only picks the tool and
                writes the sentence.
              </p>
            </div>
            <StatusPill status={status} />
          </header>

          <div
            ref={logRef}
            role="log"
            aria-live="polite"
            aria-label="Conversation"
            className="flex flex-1 flex-col gap-3 overflow-y-auto bg-[#F7F6F4] p-5"
          >
            {messages.length === 0 && !pending && (
              <div className="mx-auto mt-10 max-w-sm text-center">
                <h2 className="m-0 text-[15px] font-semibold text-[#1F1F1F]">
                  Ask about your sales
                </h2>
                <p className="m-0 mt-1.5 text-[12.5px] leading-normal text-[#6B6B6B]">
                  Orders, revenue, best sellers, payment methods or coupon use.
                  <br />
                  English or বাংলা. Pick a question on the right or type your
                  own.
                </p>
              </div>
            )}
            {messages.map((m) => (
              <MessageView
                key={m.id}
                m={m}
                onRetry={(q) => void ask(q, { retry: true })}
              />
            ))}
            {pending && <TypingBubble pending={pending} />}
          </div>

          {/* mobile: questions as a chip row above the input */}
          <div className="flex gap-2 overflow-x-auto border-t border-[#EEECE8] bg-white px-3 pt-3 lg:hidden">
            {questions.map((q) => (
              <button
                key={q.tool}
                type="button"
                aria-label={q.question}
                disabled={busy}
                onClick={() => void ask(q.question)}
                className={`h-8 shrink-0 cursor-pointer rounded-full border px-3 text-[12px] font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS} ${
                  pending?.question === q.question
                    ? "border-[#B5461B] bg-[#FFF5F0] text-[#B5461B]"
                    : "border-[#E5E3DE] bg-white text-[#1F1F1F] hover:border-[#B5461B]/50 hover:bg-[#FFF9F6]"
                }`}
              >
                {q.title}
              </button>
            ))}
          </div>

          <form
            onSubmit={submit}
            className="flex items-end gap-2 bg-white p-3 lg:border-t lg:border-[#EEECE8]"
          >
            <label htmlFor="assistant-input" className="sr-only">
              Ask a sales question
            </label>
            <textarea
              id="assistant-input"
              ref={inputRef}
              rows={1}
              value={draft}
              disabled={busy}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onInputKey}
              placeholder={
                narrow
                  ? "Ask about sales…"
                  : "Ask about sales… e.g. revenue on 21 Nov"
              }
              className="min-h-10.5 min-w-0 flex-1 resize-none rounded-[10px] border border-[#E0DED9] bg-white px-3 py-2.5 text-[13.5px] leading-[1.4] text-[#1F1F1F] placeholder:text-[#A3A19C] focus:border-[#B5461B] focus:ring-2 focus:ring-[#B5461B]/15 focus:outline-none disabled:bg-[#FAF9F7]"
            />
            <button
              type="submit"
              disabled={!canSend}
              aria-label={busy ? "Sending" : "Send"}
              className={`inline-flex h-10.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-[10px] px-4.5 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed ${FOCUS} ${
                busy
                  ? "bg-[#B5461B] text-white"
                  : canSend
                    ? "bg-[#B5461B] text-white hover:bg-[#9C3A15]"
                    : "bg-[#E2E1DE] text-[#8A8A8A]"
              }`}
            >
              {busy ? (
                <LoaderCircle
                  className="size-4 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <>
                  <ArrowRight className="size-4" aria-hidden="true" />
                  Send
                </>
              )}
            </button>
          </form>
        </section>

        {/* sidebar */}
        <aside className="flex flex-col gap-3 lg:sticky lg:top-6">
          <section
            aria-labelledby="can-answer"
            className="hidden rounded-[14px] border border-[#E8E6E1] bg-white p-3 lg:block"
          >
            <h2
              id="can-answer"
              className="m-0 mb-2.5 text-[13.5px] font-bold text-[#1F1F1F]"
            >
              What I can answer
            </h2>
            <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
              {questions.map((q, i) => {
                const active = pending?.question === q.question;
                return (
                  <li key={q.tool}>
                    <button
                      type="button"
                      aria-label={q.question}
                      disabled={busy && !active}
                      onClick={() => void ask(q.question)}
                      className={`group flex w-full cursor-pointer items-start gap-2 rounded-[10px] border px-2.5 py-2.25 text-left transition-colors disabled:cursor-not-allowed ${FOCUS} ${
                        active
                          ? "border-[#B5461B] bg-[#FFF5F0]"
                          : "border-[#E5E3DE] bg-white hover:border-[#B5461B]/50 hover:bg-[#FFF9F6] disabled:hover:border-[#E5E3DE] disabled:hover:bg-white"
                      }`}
                    >
                      <span className="mt-px flex size-4.5 shrink-0 items-center justify-center rounded-full bg-[#F0EFEC] text-[10px] font-semibold text-[#6B6B6B] tabular-nums">
                        {i + 1}
                      </span>
                      <span className="min-w-0">
                        <span
                          className={`block text-[12.5px] leading-snug font-semibold ${
                            active
                              ? "text-[#B5461B]"
                              : "text-[#1F1F1F] group-enabled:group-hover:text-[#B5461B]"
                          }`}
                        >
                          {q.title}
                        </span>
                        <span className="mt-0.5 block truncate font-mono text-[10px] text-[#8A8A8A]">
                          {q.tool}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>

          <section
            aria-labelledby="not-in-data"
            className="rounded-[14px] border border-[#F0DDA8] bg-[#FFF8E6] px-3.5 py-3 text-[#9A5B12]"
          >
            <h2
              id="not-in-data"
              className="m-0 flex items-center gap-1.5 text-[12.5px] font-bold"
            >
              <TriangleAlert className="size-3.5" aria-hidden="true" />
              Not in the data
            </h2>
            <p className="m-0 mt-1 text-[12px] leading-normal">
              Customers, names, profit and staff are not stored in orders, so
              the assistant says so instead of guessing.
            </p>
          </section>
        </aside>
      </div>
    </main>
  );
};

export default SalesAssistantPage;
