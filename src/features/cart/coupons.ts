import { zonedMinutes } from "../engine/time";

// LEGACY: removed when checkout and orders move to priceCart.
const dhakaMinutes = (epochMs: number) => zonedMinutes(epochMs, "Asia/Dhaka");

export type PaymentMethod = "card" | "bkash" | "cash";

export interface Coupon {
  code: string;
  kind: "percent" | "flat";
  value: number;
  minSubtotal?: number;
  /** Valid only before this many minutes after midnight, Dhaka time. */
  validBeforeDhakaMin?: number;
}

export const COUPONS: Coupon[] = [
  { code: "MORNING15", kind: "percent", value: 15, validBeforeDhakaMin: 11 * 60 },
  { code: "SAVE50", kind: "flat", value: 50, minSubtotal: 500 },
];

/** The coupon advertised in the checkout fine print. */
export const FEATURED_COUPON = COUPONS[0];

export const findCoupon = (code: string) =>
  COUPONS.find((c) => c.code === code.trim().toUpperCase());

export const couponLabel = (c: Coupon) =>
  c.kind === "percent" ? `${c.value}% off` : `${c.value.toFixed(2)} off`;

/** Minutes left in a coupon's daily window, or null if it has none. */
export const couponMinutesLeft = (c: Coupon, now: number) =>
  c.validBeforeDhakaMin === undefined
    ? null
    : Math.max(0, c.validBeforeDhakaMin - dhakaMinutes(now));

export type CouponCheck = { ok: true } | { ok: false; reason: string };

/** Is the coupon usable on a cart with this subtotal at server time `now`? */
export const checkCoupon = (
  c: Coupon,
  subtotal: number,
  now: number,
): CouponCheck => {
  if (couponMinutesLeft(c, now) === 0) return { ok: false, reason: "Coupon expired" };
  if (subtotal <= 0 || (c.minSubtotal && subtotal < c.minSubtotal))
    return { ok: false, reason: "Not valid for this cart" };
  return { ok: true };
};
