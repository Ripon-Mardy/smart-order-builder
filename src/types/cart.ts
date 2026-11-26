export type AddState = "idle" | "loading" | "success";
export type PricingStatus = "syncing" | "ready" | "error";
export type HoldTone = "empty" | "normal" | "lastMinute" | "expired";

/** Ingredient id → units. */
export type IngredientCounts = Record<string, number>;

/** One cart line as the server stores it: a reservation of ingredients. */
export interface CartLine {
  id: string;
  options: Record<string, number>;
  qty: number;
  /** Ingredients this line holds while active. */
  allocation: IngredientCounts;
  /** Server time (ms). */
  reservedAt: number;
  /** Server time (ms) when the hold ends. */
  expiresAt: number;
  /** "expired" lines hold nothing and are read-only (remove only). */
  status: "active" | "expired";
}

/** Availability of one ingredient right now. */
export interface StockLevel {
  id: string;
  name: string;
  available: number;
}

export type PaymentMethod = "card" | "bkash" | "cash";
