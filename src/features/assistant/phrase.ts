import type { ToolCall, ToolResult } from "./tools";

const numbersIn = (text: string): string[] =>
  (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, ""));

export const usesOnlyKnownNumbers = (
  reply: string,
  result: ToolResult,
  question: string,
): boolean => {
  if (/[০-৯]/.test(reply)) return false;
  const resultText = JSON.stringify(result);
  const known = new Set([
    ...numbersIn(resultText),
    ...numbersIn(question),
    ...(resultText.match(/\d+/g) ?? []),
  ]);
  return numbersIn(reply).every((n) => known.has(n));
};

const list = (value: unknown): string =>
  Array.isArray(value) ? value.join(", ") : "";

export const phraseFromResult = (call: ToolCall, r: ToolResult): string => {
  switch (call.name) {
    case "countOrders":
      return `There are **${r.count} orders** (${r.seed} seed, ${r.new} new).`;
    case "totalRevenue":
      return `Total revenue is **${r.revenueBdt} BDT** across **${r.orders} orders**.`;
    case "bestSellingOption":
      return r.option
        ? `The best seller is **${r.option}** with **${r.units} units** sold.`
        : "No options have been sold yet.";
    case "revenueByPaymentMethod":
      return `Revenue by method: ${Object.entries(
        r.byMethodBdt as Record<string, string>,
      )
        .map(([method, bdt]) => `${method} **${bdt} BDT**`)
        .join(", ")}.`;
    case "averageOrderValue":
      return `The average order is **${r.averageBdt} BDT** (${r.revenueBdt} BDT ÷ ${r.orders} orders).`;
    case "couponUsage":
      return `Coupon ${r.code} was applied on **${r.applied} of ${r.entered} orders** that entered it.`;
    case "ordersOnDate":
      return r.orders
        ? `On ${r.date} there were **${r.orders} orders** worth **${r.revenueBdt} BDT** (${list(r.ids)}).`
        : `There were **no orders** on ${r.date}.`;
  }
};
