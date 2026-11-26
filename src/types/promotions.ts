export interface FreeCheapestDiscount {
  id: string;
  type: "freeCheapest";
  label: string;
  groupId: string;
  every: number;
}

export interface PercentWhenDiscount {
  id: string;
  type: "percentWhen";
  label: string;
  percent: number;
  conditions: { groupId: string; minUnits: number }[];
}

export type ItemDiscount = FreeCheapestDiscount | PercentWhenDiscount;

export interface FlatOverSubtotalDiscount {
  id: string;
  type: "flatOverSubtotal";
  label: string;
  minSubtotal: number;
  amount: number;
}

export interface CouponDiscount {
  id: string;
  type: "coupon";
  label: string;
  code: string;
  percent: number;
  cap: number;

  validBefore: string;
}

export type CartDiscount = FlatOverSubtotalDiscount | CouponDiscount;

export interface Promotions {
  itemDiscounts: ItemDiscount[];

  cartDiscounts: CartDiscount[];

  tieWinner: string;
  vatPercent: number;
}
