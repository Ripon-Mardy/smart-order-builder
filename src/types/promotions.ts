/** Promotion config served by the mock API. All money is integer poisha. */

/** Every `every` units in a group, the cheapest floor(n / every) units are free (per item unit). */
export interface FreeCheapestDiscount {
  id: string;
  type: "freeCheapest";
  label: string;
  groupId: string;
  every: number;
}

/** Percent off the running unit price when every group condition is met (per item unit). */
export interface PercentWhenDiscount {
  id: string;
  type: "percentWhen";
  label: string;
  percent: number;
  conditions: { groupId: string; minUnits: number }[];
}

export type ItemDiscount = FreeCheapestDiscount | PercentWhenDiscount;

/** Flat amount off when the cart subtotal reaches a threshold. */
export interface FlatOverSubtotalDiscount {
  id: string;
  type: "flatOverSubtotal";
  label: string;
  minSubtotal: number;
  amount: number;
}

/** Coupon: percent off the subtotal, capped, valid only before a local time. */
export interface CouponDiscount {
  id: string;
  type: "coupon";
  label: string;
  code: string;
  percent: number;
  cap: number;
  /** "HH:MM" in the menu's time zone; valid strictly before this time. */
  validBefore: string;
}

export type CartDiscount = FlatOverSubtotalDiscount | CouponDiscount;

export interface Promotions {
  /** Applied in this order to every item unit. */
  itemDiscounts: ItemDiscount[];
  /** Only one applies: the largest. */
  cartDiscounts: CartDiscount[];
  /** Id of the cart discount that wins a tie. */
  tieWinner: string;
  vatPercent: number;
}
