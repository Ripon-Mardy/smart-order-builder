import { findCoupon, type PaymentMethod } from "../cart/coupons";
import { C1_AMOUNT, C1_MIN_SUBTOTAL, type CartRule, type StoredOrder } from "./engine";

const grouped2 = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const grouped0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** 48000 poisha → "480.00" */
export const bdt = (poisha: number) => grouped2.format(poisha / 100);
/** 122800 poisha → "1,228" (payable is already whole BDT) */
export const bdtWhole = (poisha: number) => grouped0.format(poisha / 100);
export const num = (n: number) => grouped0.format(n);
export const num2 = (n: number) => grouped2.format(n);

const dayFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dhaka",
  day: "numeric",
  month: "short",
});
const timeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dhaka",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "26 Nov · 04:45", always in Asia/Dhaka. */
export const dhakaDateTime = (iso: string) => {
  const d = new Date(iso);
  return `${dayFmt.format(d)} · ${timeFmt.format(d)}`;
};
export const dhakaTime = (iso: string) => timeFmt.format(new Date(iso));

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  card: "Card",
  bkash: "bKash",
  cash: "Cash",
};

export const itemCount = (o: StoredOrder) => o.lines.reduce((s, l) => s + l.qty, 0);

const RULE_NAME: Record<CartRule, string> = {
  P1: "P1 combo",
  C1: "C1",
  coupon: "the coupon",
};

const cutoffLabel = (code: string) => {
  const min = findCoupon(code)?.validBeforeDhakaMin;
  return min === undefined
    ? "the cutoff"
    : `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")} cutoff`;
};

/** Short reason for a "Not applied" badge tooltip. */
export const couponNotAppliedReason = (o: StoredOrder): string | null => {
  const c = o.pricing.coupon;
  if (!c || c.applied) return null;
  switch (c.reason) {
    case "after_cutoff":
      return `Entered at ${dhakaTime(o.createdAt)}, after the ${cutoffLabel(c.code)}`;
    case "below_minimum":
      return "Subtotal is under the coupon's minimum";
    case "outranked":
      return `${o.pricing.cartRule ? RULE_NAME[o.pricing.cartRule] : "Another rule"} gave a bigger discount`;
    default:
      return "Unknown coupon code";
  }
};

/**
 * Explains which cart rules applied, e.g.
 * "MORNING15 entered at 04:45 and applied: −72.00; subtotal 480.00 is under 1,200, so no C1."
 * Null when no coupon was entered.
 */
export const explainCoupon = (o: StoredOrder): string | null => {
  const p = o.pricing;
  const c = p.coupon;
  if (!c) return null;
  const at = dhakaTime(o.createdAt);
  const parts: string[] = [];

  if (c.applied) parts.push(`${c.code} entered at ${at} and applied: −${bdt(p.cartDiscount)}`);
  else if (c.reason === "after_cutoff")
    parts.push(`${c.code} entered at ${at} — after ${cutoffLabel(c.code)}, not applied`);
  else if (c.reason === "below_minimum")
    parts.push(`${c.code} entered at ${at} — subtotal under its minimum, not applied`);
  else if (c.reason === "outranked")
    parts.push(
      `${c.code} entered at ${at} would give −${bdt(p.cartCandidates.coupon)}, but ${RULE_NAME[p.cartRule!]} gives more, so not applied`,
    );
  else parts.push(`${c.code} entered at ${at} — unknown code, not applied`);

  const c1Min = num(C1_MIN_SUBTOTAL / 100);
  if (p.subtotal < C1_MIN_SUBTOTAL) parts.push(`subtotal ${bdt(p.subtotal)} is under ${c1Min}, so no C1`);
  else if (p.cartRule === "C1") parts.push(`subtotal ${bdt(p.subtotal)} reaches ${c1Min}, so C1 applied: −${bdt(C1_AMOUNT)}`);
  else parts.push(`subtotal ${bdt(p.subtotal)} reaches ${c1Min}, but C1 (−${bdt(C1_AMOUNT)}) is smaller`);

  if (p.cartCandidates.P1 > 0)
    parts.push(
      p.cartRule === "P1"
        ? `P1 combo applied: −${bdt(p.cartCandidates.P1)}`
        : `P1 combo (−${bdt(p.cartCandidates.P1)}) doesn't stack`,
    );
  if (p.extrasDiscount > 0) parts.push(`P2 free extras: −${bdt(p.extrasDiscount)}`);

  return parts.join("; ") + ".";
};
