/**
 * `npm run answers` — prints the ANSWERS.md numbers by calling the real
 * engines (pricing, stock, search, stats) on the fixtures. Nothing here is
 * hardcoded except the questions' inputs.
 */
import { menu } from "../src/mocks/data/menu";
import { promotions } from "../src/mocks/data/promotions";
import { inventory } from "../src/mocks/data/inventory";
import { itemA, itemB, itemBMoreFried, itemC } from "../src/mocks/data/acceptanceItems";
import { makeTestDb } from "../src/mocks/testing/testDb";
import { priceCart, priceUnit, type CartInput } from "../src/features/engine/pricing";
import { ingredientsFor, maxCopies, stockCounts } from "../src/features/engine/stock";
import { cheapestValidConfiguration } from "../src/features/engine/search";
import { formatBdt, formatWholeBdt } from "../src/features/engine/money";
import {
  averageOrderValue,
  bestSellingOption,
  couponUsage,
  revenueByPaymentMethod,
  totalRevenue,
} from "../src/features/orders/stats";
import type { StoredOrder } from "../src/types/orders";

const bdt = formatBdt;
const dhaka = (hhmm: string) => Date.parse(`2026-11-26T${hhmm}:00+06:00`);
const optionNames = (options: Record<string, number>) =>
  Object.entries(options)
    .map(([id, qty]) => {
      const name = menu.groups.flatMap((g) => g.options).find((o) => o.id === id)?.name ?? id;
      return qty > 1 ? `${name} ×${qty}` : name;
    })
    .join(" + ");

/** Print a cart's price with every step, so the working can be checked by hand. */
const showWorking = (label: string, cart: CartInput, at: number) => {
  const p = priceCart(cart, menu, promotions, at);
  console.log(`  ${label}`);
  p.lines.forEach((line, i) => {
    const discounts = line.itemDiscounts.map((d) => `${d.id} −${bdt(d.amount)}`).join(", ") || "none";
    console.log(
      `    line ${i + 1}: unit subtotal ${bdt(line.unitSubtotal)}, item discounts ${discounts} → unit ${bdt(line.unitPrice)} × ${line.qty} = ${bdt(line.lineTotal)}`,
    );
  });
  const t = p.totals;
  console.log(`    subtotal                ${bdt(t.subtotal)}`);
  console.log(
    `    cart discount           ${t.cartDiscount ? `${t.cartDiscount.id} −${bdt(t.cartDiscount.amount)}` : "none"}` +
      (p.coupon && !p.coupon.applied ? `  (coupon ${p.coupon.code}: ${p.coupon.reason})` : ""),
  );
  console.log(`    discounted subtotal     ${bdt(t.discountedSubtotal)}`);
  console.log(
    `    VAT ${promotions.vatPercent}%                  ${bdt(t.vat)}   = floor((2 × ${t.discountedSubtotal} × ${promotions.vatPercent} + 100) / 200) poisha`,
  );
  console.log(`    before rounding         ${bdt(t.discountedSubtotal + t.vat)}`);
  console.log(`    payable (half-up, BDT)  ${formatWholeBdt(t.payable)}`);
};

const heading = (q: string) => console.log(`\n${q}`);

/* Q1 */
heading("Q1. How many of item C fit in an empty cart?");
const empty = stockCounts(inventory);
const perC = ingredientsFor(itemC, 1, menu);
for (const [ingredient, units] of Object.entries(perC)) {
  console.log(`  ${ingredient}: ${empty[ingredient]} in stock ÷ ${units} per item = ${Math.floor(empty[ingredient] / units)}`);
}
const q1 = maxCopies(itemC, empty, menu);
console.log(`  → ${q1.copies} × item C, limited by ${q1.limitedBy}`);

/* Q2 */
heading("Q2. Cheapest valid configuration (searched, not hardcoded)");
const q2 = cheapestValidConfiguration(menu, promotions);
if (q2) {
  console.log(`  searched ${q2.validCount.toLocaleString("en-US")} valid configurations`);
  console.log(`  → ${optionNames(q2.options)} = ${bdt(q2.unitPrice)}`);
}

/* Q3 */
heading("Q3. A ×3 with MORNING15");
const q3: CartInput = { lines: [{ qty: 3, options: itemA }], couponCode: "MORNING15" };
console.log(`  A unit price ${bdt(priceUnit(itemA, menu, promotions).unitPrice)}; A ×3 = ${bdt(priceCart(q3, menu, promotions, dhaka("10:30")).totals.subtotal)}`);
showWorking("at 10:30 Dhaka:", q3, dhaka("10:30"));
showWorking("at 11:30 Dhaka:", q3, dhaka("11:30"));

/* Q4 */
heading("Q4. Cart after TC-10 (B edited to Omelette ×1 + Fried ×3, plus C ×2) at 11:30");
showWorking("at 11:30 Dhaka:", { lines: [{ qty: 1, options: itemBMoreFried }, { qty: 2, options: itemC }], couponCode: null }, dhaka("11:30"));
console.log(`  (B before the edit was ${bdt(priceUnit(itemB, menu, promotions).unitPrice)})`);

/* Q5–Q8: seed orders priced by our engine at their own createdAt */
const orders = makeTestDb().db.listOrders().body.orders as StoredOrder[];
heading("Seed orders (priced at their own createdAt, with their coupon)");
for (const o of orders) {
  const cart = o.totals.cartDiscount ? `${o.totals.cartDiscount.id} −${bdt(o.totals.cartDiscount.amount)}` : "no cart discount";
  console.log(`  ${o.id}  ${o.createdAt.slice(11, 16)}  ${o.paymentMethod.padEnd(5)}  payable ${formatWholeBdt(o.totals.payable).padStart(5)}  (${cart})`);
}

heading("Q5. Total revenue");
console.log(`  → ${formatWholeBdt(totalRevenue(orders))} BDT`);

heading("Q6. Best-selling option (units = line qty × option qty)");
const best = bestSellingOption(orders);
const bestName = menu.groups.flatMap((g) => g.options).find((o) => o.id === best?.optionId)?.name;
console.log(`  → ${bestName}, ${best?.units} units`);

heading("Q7. Revenue by payment method");
console.log(
  `  → ${Object.entries(revenueByPaymentMethod(orders))
    .map(([method, poisha]) => `${method} ${formatWholeBdt(poisha)}`)
    .join(" · ")}`,
);

heading("Q8. Average order value");
console.log(`  ${orders.map((o) => formatWholeBdt(o.totals.payable)).join(" + ")} = ${formatWholeBdt(totalRevenue(orders))}`);
console.log(`  ${formatWholeBdt(totalRevenue(orders))} ÷ ${orders.length} orders = ${bdt(averageOrderValue(orders))}`);
console.log(`  → ${bdt(averageOrderValue(orders))} BDT`);

const usage = couponUsage(orders, "MORNING15");
console.log(`\nCoupon MORNING15: applied ${usage.applied} of ${usage.entered} entered (not applied: ${usage.notAppliedIds.join(", ")})`);
