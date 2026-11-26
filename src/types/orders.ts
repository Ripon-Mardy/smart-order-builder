import type { CartPrice, PricedLine } from "../features/engine/pricing";
import type { PaymentMethod } from "./cart";

/** A stored order (D6 shape). All money in integer poisha. */
export interface StoredOrder {
  id: string;
  /** ISO 8601 with the menu's zone offset, e.g. "2026-11-26T10:42:13+06:00". */
  createdAt: string;
  source: "seed" | "checkout";
  paymentMethod: PaymentMethod;
  currency: string;
  moneyUnit: "poisha";
  lines: PricedLine[];
  /** Entered code and whether it applied; null when no code was entered. */
  coupon: CartPrice["coupon"];
  totals: CartPrice["totals"];
  payableBDT: number;
}
