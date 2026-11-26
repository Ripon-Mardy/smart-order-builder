import type { Menu, MenuGroup, MenuOption, Selection } from "../../types/menu";
import type {
  CartDiscount,
  CouponDiscount,
  FreeCheapestDiscount,
  ItemDiscount,
  PercentWhenDiscount,
  Promotions,
} from "../../types/promotions";
import { percentOf, roundToWholeBdt } from "./money";
import { parseHourMinute, zonedMinutes } from "./time";

/**
 * Pricing engine. Pure, integer poisha only, shared by the mock server,
 * the UI and the tests (same import). Order of steps:
 *   1. unit subtotal = base + Σ option price × qty
 *   2. item discounts per unit, in promotions order (P2 then P1)
 *   3. line = unit price × qty; subtotal = Σ lines
 *   4. one cart discount: the largest wins, a tie goes to promotions.tieWinner
 *   5. VAT % of the discounted subtotal; payable rounded half-up to whole BDT
 */

export interface CartLineInput {
  qty: number;
  options: Selection;
}

export interface CartInput {
  lines: CartLineInput[];
  couponCode: string | null;
}

export interface AppliedDiscount {
  id: string;
  amount: number;
}

export interface UnitPrice {
  unitSubtotal: number;
  itemDiscounts: AppliedDiscount[];
  unitPrice: number;
}

export interface PricedLine extends UnitPrice {
  qty: number;
  options: Selection;
  lineTotal: number;
}

export interface CouponStatus {
  code: string;
  applied: boolean;
  /** Why it wasn't applied; null when applied. */
  reason: string | null;
}

export interface CartTotals {
  subtotal: number;
  cartDiscount: AppliedDiscount | null;
  discountedSubtotal: number;
  vat: number;
  /** Rounded half-up to whole BDT, still in poisha. */
  payable: number;
}

export interface CartPrice {
  lines: PricedLine[];
  coupon: CouponStatus | null;
  totals: CartTotals;
  payableBDT: number;
}

/* ---------------- step 1: unit subtotal ---------------- */

/** Units picked in one group, e.g. 4 eggs. */
export const groupUnits = (group: MenuGroup, options: Selection): number =>
  group.options.reduce((sum, o) => sum + (options[o.id] ?? 0), 0);

/** Base price plus every option's price × qty. */
export const unitSubtotal = (options: Selection, menu: Menu): number =>
  menu.groups
    .flatMap((g) => g.options)
    .reduce((sum, o) => sum + o.price * (options[o.id] ?? 0), menu.basePrice);

/* ---------------- step 2: item discounts ---------------- */

/** Free-cheapest (P2): which units are free — option id → free count. Cheapest units first. */
export const freeCheapestUnits = (
  d: FreeCheapestDiscount,
  options: Selection,
  menu: Menu,
): Record<string, number> => {
  const group = menu.groups.find((g) => g.id === d.groupId);
  if (!group) return {};
  const units: MenuOption[] = [];
  for (const option of group.options) {
    for (let i = 0; i < (options[option.id] ?? 0); i++) units.push(option);
  }
  const freeCount = Math.floor(units.length / d.every);
  const free: Record<string, number> = {};
  for (const option of units.sort((a, b) => a.price - b.price).slice(0, freeCount)) {
    free[option.id] = (free[option.id] ?? 0) + 1;
  }
  return free;
};

/** Free-cheapest (P2): every `every` units, the cheapest floor(n / every) units cost nothing. */
const freeCheapestAmount = (d: FreeCheapestDiscount, options: Selection, menu: Menu): number =>
  Object.entries(freeCheapestUnits(d, options, menu)).reduce(
    (sum, [id, count]) => sum + (findOption(menu, id)?.price ?? 0) * count,
    0,
  );

/** Percent-when (P1): percent off the running amount if every group has enough units. */
const percentWhenAmount = (
  d: PercentWhenDiscount,
  options: Selection,
  menu: Menu,
  runningAmount: number,
): number => {
  const allMet = d.conditions.every((c) => {
    const group = menu.groups.find((g) => g.id === c.groupId);
    return group !== undefined && groupUnits(group, options) >= c.minUnits;
  });
  return allMet ? percentOf(runningAmount, d.percent) : 0;
};

/** Amount one item discount takes off, given the amount left after earlier discounts. */
const itemDiscountAmount = (
  d: ItemDiscount,
  options: Selection,
  menu: Menu,
  runningAmount: number,
): number =>
  d.type === "freeCheapest"
    ? freeCheapestAmount(d, options, menu)
    : percentWhenAmount(d, options, menu, runningAmount);

/** Price of one unit of an item: subtotal, the item discounts that applied, final unit price. */
export const priceUnit = (options: Selection, menu: Menu, promos: Promotions): UnitPrice => {
  const subtotal = unitSubtotal(options, menu);
  const applied: AppliedDiscount[] = [];
  let running = subtotal;
  for (const discount of promos.itemDiscounts) {
    const amount = Math.min(running, itemDiscountAmount(discount, options, menu, running));
    if (amount > 0) {
      applied.push({ id: discount.id, amount });
      running -= amount;
    }
  }
  return { unitSubtotal: subtotal, itemDiscounts: applied, unitPrice: running };
};

/* ---------------- step 4: one cart discount ---------------- */

/** Is the coupon's code the one the customer typed? */
const matchesCode = (d: CouponDiscount, code: string | null): boolean =>
  code !== null && d.code.toUpperCase() === code.trim().toUpperCase();

/** Valid strictly before the coupon's local cut-off time. */
const couponInWindow = (d: CouponDiscount, serverTime: number, timeZone: string): boolean =>
  zonedMinutes(serverTime, timeZone) < parseHourMinute(d.validBefore);

/** What one cart discount would give, or null if it doesn't qualify. */
const cartDiscountAmount = (
  d: CartDiscount,
  subtotal: number,
  couponCode: string | null,
  serverTime: number,
  timeZone: string,
): number | null => {
  if (d.type === "flatOverSubtotal") {
    return subtotal >= d.minSubtotal ? Math.min(d.amount, subtotal) : null;
  }
  if (!matchesCode(d, couponCode) || !couponInWindow(d, serverTime, timeZone)) return null;
  return Math.min(percentOf(subtotal, d.percent), d.cap, subtotal);
};

/** Largest qualifying cart discount; on a tie the configured winner takes it. */
const pickCartDiscount = (
  candidates: AppliedDiscount[],
  tieWinner: string,
): AppliedDiscount | null => {
  let best: AppliedDiscount | null = null;
  for (const c of candidates) {
    const beats = best === null || c.amount > best.amount;
    const winsTie = best !== null && c.amount === best.amount && c.id === tieWinner;
    if (beats || winsTie) best = c;
  }
  return best;
};

/** Records an entered coupon code and, if it wasn't used, why. */
const couponStatus = (
  couponCode: string | null,
  promos: Promotions,
  chosen: AppliedDiscount | null,
  serverTime: number,
  timeZone: string,
): CouponStatus | null => {
  if (!couponCode || couponCode.trim() === "") return null;
  const code = couponCode.trim().toUpperCase();
  const coupon = promos.cartDiscounts.find(
    (d): d is CouponDiscount => d.type === "coupon" && matchesCode(d, code),
  );
  if (!coupon) return { code, applied: false, reason: "Unknown coupon code" };
  if (!couponInWindow(coupon, serverTime, timeZone)) {
    return { code, applied: false, reason: `Only valid before ${coupon.validBefore} (${timeZone})` };
  }
  if (chosen?.id !== coupon.id) {
    return { code, applied: false, reason: `${chosen?.id ?? "Another discount"} gives a bigger discount` };
  }
  return { code, applied: true, reason: null };
};

/* ---------------- the whole cart ---------------- */

/** Prices a cart at a server time. Same function on the mock server, in the UI and in tests. */
export const priceCart = (
  cart: CartInput,
  menu: Menu,
  promos: Promotions,
  serverTime: number,
): CartPrice => {
  const lines: PricedLine[] = cart.lines.map((line) => {
    const unit = priceUnit(line.options, menu, promos);
    return { qty: line.qty, options: line.options, ...unit, lineTotal: unit.unitPrice * line.qty };
  });
  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);

  const candidates: AppliedDiscount[] = [];
  for (const d of promos.cartDiscounts) {
    const amount = cartDiscountAmount(d, subtotal, cart.couponCode, serverTime, menu.timeZone);
    if (amount !== null && amount > 0) candidates.push({ id: d.id, amount });
  }
  const cartDiscount = pickCartDiscount(candidates, promos.tieWinner);
  const discountedSubtotal = subtotal - (cartDiscount?.amount ?? 0);
  const vat = percentOf(discountedSubtotal, promos.vatPercent);
  const payable = roundToWholeBdt(discountedSubtotal + vat);

  return {
    lines,
    coupon: couponStatus(cart.couponCode, promos, cartDiscount, serverTime, menu.timeZone),
    totals: { subtotal, cartDiscount, discountedSubtotal, vat, payable },
    payableBDT: payable / 100,
  };
};

/** Label for a discount id from the promotions config (e.g. "P1" → "Combo 10%"). */
export const discountLabel = (id: string, promos: Promotions): string =>
  [...promos.itemDiscounts, ...promos.cartDiscounts].find((d) => d.id === id)?.label ?? id;

/** Option lookup used by UI and stats. */
export const findOption = (menu: Menu, id: string): MenuOption | undefined =>
  menu.groups.flatMap((g) => g.options).find((o) => o.id === id);

/* ---------------- LEGACY (removed once the builder uses priceUnit) ---------------- */
// Kept only so the old builder compiles between refactor commits.

export const EXTRAS_GROUP_ID = "extras";
export const COMBO_GROUP_IDS = ["bread", "eggs", "protein"];
export const COMBO_RATE = 0.1;

export interface PriceBreakdown {
  base: number;
  options: number;
  subtotal: number;
  extrasCount: number;
  extrasFreeUnits: MenuOption[];
  extrasDiscount: number;
  comboMet: boolean;
  comboDiscount: number;
  unitPrice: number;
}

const legacyRound2 = (n: number) => Math.round(n * 100) / 100;

/** Every 3rd extra is free — the cheapest units go first. */
export const freeExtras = (
  selection: Selection,
  options: MenuOption[],
): MenuOption[] => {
  const units = options.flatMap((o) =>
    Array<MenuOption>(Math.max(0, selection[o.id] ?? 0)).fill(o),
  );
  return units
    .sort((a, b) => a.price - b.price)
    .slice(0, Math.floor(units.length / 3));
};

export const price = (selection: Selection, menu: Menu): PriceBreakdown => {
  const qtyOf = (id: string) => Math.max(0, selection[id] ?? 0);

  const options = menu.groups
    .flatMap((g) => g.options)
    .reduce((sum, o) => sum + o.price * qtyOf(o.id), 0);
  const subtotal = menu.basePrice + options;

  const extras = menu.groups.find((g) => g.id === EXTRAS_GROUP_ID);
  const extrasFreeUnits = extras ? freeExtras(selection, extras.options) : [];
  const extrasCount =
    extras?.options.reduce((sum, o) => sum + qtyOf(o.id), 0) ?? 0;
  const extrasDiscount = extrasFreeUnits.reduce((sum, o) => sum + o.price, 0);

  // Combo: at least one item from each of bread, eggs and protein.
  const comboMet = COMBO_GROUP_IDS.every((gid) =>
    menu.groups
      .find((g) => g.id === gid)
      ?.options.some((o) => qtyOf(o.id) > 0),
  );
  const comboDiscount = comboMet ? legacyRound2(subtotal * COMBO_RATE) : 0;

  return {
    base: menu.basePrice,
    options,
    subtotal,
    extrasCount,
    extrasFreeUnits,
    extrasDiscount,
    comboMet,
    comboDiscount,
    unitPrice: legacyRound2(Math.max(0, subtotal - extrasDiscount - comboDiscount)),
  };
};
