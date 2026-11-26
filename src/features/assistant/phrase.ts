/**
 * Turns a tool result into one sentence, and checks model-written sentences
 * for invented numbers. Import-free (shared with the Node-side Vite route).
 */

/** Results are plain data with numbers already formatted for display. */
export type ToolResult = Record<string, unknown>;

type Lang = "en" | "bn";
type Fields = Record<string, string | number | string[] | null>;

const list = (ids: unknown) => (Array.isArray(ids) ? ids.join(", ") : "");

const TEMPLATES: Record<string, Record<Lang, (r: Fields) => string>> = {
  countOrders: {
    en: (r) => `There are **${r.count} orders**: ${r.seed} seed and ${r.new} new.`,
    bn: (r) => `মোট **${r.count}টি অর্ডার** আছে: ${r.seed}টি সিড ও ${r.new}টি নতুন।`,
  },
  totalRevenue: {
    en: (r) => `Total revenue is **${r.revenueBdt} BDT** across **${r.orders} orders**.`,
    bn: (r) => `মোট আয় **${r.revenueBdt} BDT**, **${r.orders}টি অর্ডার** থেকে।`,
  },
  bestSellingOption: {
    en: (r) =>
      r.option
        ? `The best seller is **${r.option}** with **${r.units} units** sold.`
        : "No options have been sold yet.",
    bn: (r) =>
      r.option
        ? `সবচেয়ে বেশি বিক্রি হয়েছে **${r.option}**, **${r.units} ইউনিট**।`
        : "এখনও কোনো অপশন বিক্রি হয়নি।",
  },
  revenueByPaymentMethod: {
    en: (r) => `Card brought in **${r.cardBdt} BDT**, bKash **${r.bkashBdt} BDT** and cash **${r.cashBdt} BDT**.`,
    bn: (r) => `কার্ডে **${r.cardBdt} BDT**, বিকাশে **${r.bkashBdt} BDT** এবং ক্যাশে **${r.cashBdt} BDT**।`,
  },
  averageOrderValue: {
    en: (r) =>
      r.orders
        ? `The average order is **${r.averageBdt} BDT** (${r.revenueBdt} BDT ÷ ${r.orders} orders).`
        : "There are no orders to average yet.",
    bn: (r) =>
      r.orders
        ? `গড় অর্ডার মূল্য **${r.averageBdt} BDT** (${r.revenueBdt} BDT ÷ ${r.orders}টি অর্ডার)।`
        : "গড় করার মতো কোনো অর্ডার এখনও নেই।",
  },
  couponUsage: {
    en: (r) =>
      !r.entered
        ? `No order entered ${r.code}.`
        : `${r.code} was applied on **${r.applied} of ${r.entered} orders** that entered it` +
          ((r.notAppliedIds as string[]).length ? `; not applied on ${list(r.notAppliedIds)}.` : "."),
    bn: (r) =>
      !r.entered
        ? `কোনো অর্ডারে ${r.code} দেওয়া হয়নি।`
        : `${r.code} দেওয়া **${r.entered}টি অর্ডারের মধ্যে ${r.applied}টিতে** প্রয়োগ হয়েছে` +
          ((r.notAppliedIds as string[]).length ? `; প্রয়োগ হয়নি: ${list(r.notAppliedIds)}।` : "।"),
  },
  ordersOnDate: {
    en: (r) =>
      r.orders
        ? `On ${r.date} there ${r.orders === 1 ? "was" : "were"} **${r.orders} order${r.orders === 1 ? "" : "s"}** worth **${r.revenueBdt} BDT** (${list(r.ids)}).`
        : `There were **no orders** on ${r.date}.`,
    bn: (r) =>
      r.orders
        ? `${r.date} তারিখে **${r.orders}টি অর্ডার**, মোট **${r.revenueBdt} BDT** (${list(r.ids)})।`
        : `${r.date} তারিখে **কোনো অর্ডার নেই**।`,
  },
  notInData: {
    en: (r) => {
      // Models often capitalise the reason; it continues the sentence here.
      const reason = String(r.reason ?? "").replace(/[.。।]+$/, "");
      return `I can't answer that — ${reason.charAt(0).toLowerCase()}${reason.slice(1)}.`;
    },
    bn: (r) => `এর উত্তর দিতে পারছি না — ${r.reason}।`,
  },
};

export const phraseLocally = (tool: string, result: ToolResult, lang: Lang) =>
  (TEMPLATES[tool] ?? TEMPLATES.notInData)[lang](result as Fields);

/** Every number in `text`, commas removed: "1,214.50 BDT on 21 Nov" → ["1214.50", "21"]. */
const numbersIn = (text: string) =>
  (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, ""));

/**
 * True when every number in `reply` also appears in the tool result (or the
 * question). This is what keeps the model from inventing or re-computing numbers.
 */
export const usesOnlyKnownNumbers = (reply: string, result: ToolResult, question: string) => {
  // Numbers must stay identical in both languages, so Bangla digits are rejected.
  if (/[০-৯]/.test(reply)) return false;
  const known = new Set([
    ...numbersIn(JSON.stringify(result)),
    ...numbersIn(question),
    // Date parts like 2026-11-21 → 2026, 11, 21
    ...(JSON.stringify(result).match(/\d+/g) ?? []),
  ]);
  return numbersIn(reply).every((n) => known.has(n));
};
