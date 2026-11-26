export type ToolName =
  | "countOrders"
  | "totalRevenue"
  | "bestSellingOption"
  | "revenueByPaymentMethod"
  | "averageOrderValue"
  | "couponUsage"
  | "ordersOnDate";

/** What the router may return: a real tool, or "no tool fits". */
export type RoutedName = ToolName | "notInData";

export interface ToolCall {
  name: RoutedName;
  args: Record<string, string>;
}

interface ParamDef {
  type: "string";
  description: string;
  required?: boolean;
}

export interface ToolDef {
  name: RoutedName;
  description: string;
  params?: Record<string, ParamDef>;
}

export const TOOL_DEFS: ToolDef[] = [
  {
    name: "countOrders",
    description: "Number of orders, split into seed and new (checkout) orders.",
  },
  {
    name: "totalRevenue",
    description: "Total revenue (sum of payable) across all orders.",
  },
  {
    name: "bestSellingOption",
    description: "The menu option sold the most units across all orders.",
  },
  {
    name: "revenueByPaymentMethod",
    description:
      "Revenue and order count per payment method: card, bKash, cash.",
  },
  { name: "averageOrderValue", description: "Average payable per order." },
  {
    name: "couponUsage",
    description:
      "How many orders entered a coupon code and how many actually got it applied.",
    params: {
      code: { type: "string", description: "Coupon code, default MORNING15." },
    },
  },
  {
    name: "ordersOnDate",
    description: "Orders and revenue on one calendar day in Asia/Dhaka.",
    params: {
      date: {
        type: "string",
        description: "Day as YYYY-MM-DD in Asia/Dhaka.",
        required: true,
      },
    },
  },
  {
    name: "notInData",
    description:
      "Use when no other tool can answer: customers, names, profit, costs, staff, stock, or anything not in the orders data.",
    params: {
      reason: {
        type: "string",
        description:
          "Short reason in the question's language, e.g. \"customer names aren't stored in orders\".",
        required: true,
      },
    },
  },
];

export const TOOL_NAMES = TOOL_DEFS.map((t) => t.name);

export const isBangla = (s: string) => /[ঀ-৿]/.test(s);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Accept a router's call only if it names a known tool with sane args. */
export const sanitizeCall = (raw: unknown, today: string): ToolCall | null => {
  if (!raw || typeof raw !== "object") return null;
  const { name, args } = raw as { name?: unknown; args?: unknown };
  if (typeof name !== "string" || !TOOL_NAMES.includes(name as RoutedName))
    return null;
  const a: Record<string, string> = {};
  if (args && typeof args === "object")
    for (const [k, v] of Object.entries(args))
      if (typeof v === "string") a[k] = v.trim();
  if (name === "ordersOnDate")
    a.date = ISO_DATE.test(a.date ?? "") ? a.date : today;
  if (name === "couponUsage") a.code = (a.code || "MORNING15").toUpperCase();
  if (name === "notInData" && !a.reason)
    a.reason = "that isn't in the orders data";
  return { name: name as RoutedName, args: a };
};

/* ---------------- keyword fallback router ---------------- */

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const toLatinDigits = (s: string) =>
  s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));

const MONTHS: [RegExp, number][] = [
  [/\bjan(uary)?\b|জানুয়ারি/, 1],
  [/\bfeb(ruary)?\b|ফেব্রুয়ারি/, 2],
  [/\bmar(ch)?\b|মার্চ/, 3],
  [/\bapr(il)?\b|এপ্রিল/, 4],
  [/\bmay\b|মে/, 5],
  [/\bjune?\b|জুন/, 6],
  [/\bjuly?\b|জুলাই/, 7],
  [/\baug(ust)?\b|আগস্ট/, 8],
  [/\bsep(t(ember)?)?\b|সেপ্টেম্বর/, 9],
  [/\boct(ober)?\b|অক্টোবর/, 10],
  [/\bnov(ember)?\b|নভেম্বর/, 11],
  [/\bdec(ember)?\b|ডিসেম্বর/, 12],
];

const pad = (n: number) => String(n).padStart(2, "0");

const shiftDay = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Find a date in the question ("21 Nov", "2026-11-21", "today", "আজ"). */
export const findDate = (question: string, today: string): string | null => {
  const q = toLatinDigits(question.toLowerCase());
  const iso = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(q);
  if (iso) return `${iso[1]}-${pad(+iso[2])}-${pad(+iso[3])}`;
  if (/\btoday\b|আজ/.test(q)) return today;
  if (/\byesterday\b|গতকাল/.test(q)) return shiftDay(today, -1);
  const month = MONTHS.find(([re]) => re.test(q))?.[1];
  const day = /\b(\d{1,2})(st|nd|rd|th)?\b/.exec(q.replace(/\d{4}/g, ""));
  if (month && day && +day[1] >= 1 && +day[1] <= 31)
    return `${today.slice(0, 4)}-${pad(month)}-${pad(+day[1])}`;
  return null;
};

const NOT_IN_DATA: [RegExp, string, string][] = [
  [
    /customer|client|who (bought|ordered|spent)|name|phone|email|গ্রাহক|ক্রেতা|নাম/,
    "customer names aren't stored in orders",
    "অর্ডারে গ্রাহকের নাম সংরক্ষিত নেই",
  ],
  [
    /profit|margin|cost|expense|লাভ|মুনাফা|খরচ/,
    "costs aren't stored, so profit can't be worked out",
    "খরচের তথ্য নেই, তাই লাভ হিসাব করা যায় না",
  ],
  [
    /staff|employee|cashier|waiter|কর্মী|স্টাফ/,
    "staff aren't recorded on orders",
    "অর্ডারে কর্মীদের তথ্য নেই",
  ],
  [
    /stock|inventory|স্টক|মজুদ/,
    "stock levels aren't part of the orders data",
    "অর্ডার ডেটায় স্টকের তথ্য নেই",
  ],
];

/** Deterministic router used when Gemini isn't configured or fails. */
export const localRoute = (question: string, today: string): ToolCall => {
  const q = question.toLowerCase();
  const bn = isBangla(question);

  for (const [re, en, bnReason] of NOT_IN_DATA)
    if (re.test(q))
      return { name: "notInData", args: { reason: bn ? bnReason : en } };

  const date = findDate(question, today);
  if (date) return { name: "ordersOnDate", args: { date } };
  if (/coupon|morning15|promo|code|কুপন/.test(q)) {
    const code =
      /\b([a-z]+\d+)\b/i.exec(question)?.[1]?.toUpperCase() ?? "MORNING15";
    return { name: "couponUsage", args: { code } };
  }
  if (/payment|method|bkash|card|cash|পেমেন্ট|বিকাশ|কার্ড|ক্যাশ|নগদ/.test(q))
    return { name: "revenueByPaymentMethod", args: {} };
  if (/average|avg|mean|per order|গড়/.test(q))
    return { name: "averageOrderValue", args: {} };
  if (/best|popular|top|most (sold|ordered)|সবচেয়ে বেশি|জনপ্রিয়/.test(q))
    return { name: "bestSellingOption", args: {} };
  if (/revenue|sales|income|earn|total|taka|bdt|আয়|বিক্রি|মোট/.test(q))
    return { name: "totalRevenue", args: {} };
  if (/how many|count|number of|orders?\b|কত|অর্ডার/.test(q))
    return { name: "countOrders", args: {} };

  return {
    name: "notInData",
    args: {
      reason: bn
        ? "এই প্রশ্নের উত্তর অর্ডার ডেটায় নেই"
        : "that isn't something the orders data covers",
    },
  };
};

/** "ordersOnDate(2026-11-21)" — how a call is shown in chips and captions. */
export const callLabel = (c: ToolCall) => {
  const args = Object.values(c.args);
  return args.length && c.name !== "notInData"
    ? `${c.name}(${args.join(", ")})`
    : c.name;
};
