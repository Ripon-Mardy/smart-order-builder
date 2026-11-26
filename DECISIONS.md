# DECISIONS.md

## ✋ C1 — Why 679.50 as a float is risky, and how VAT 75.48 is rounded

JavaScript stores numbers like 679.50 and 1,509.50 as binary floats, so some values are not stored exactly and small errors appear after multiplying. TC-06 happens to come out right, but the same VAT step goes wrong on other carts. For example, 5% of 1,281.10 is exactly 64.055 and should round to 64.06, but in JS `1281.1 * 0.05` is `64.05499999…`, which rounds down to 64.05 (I proved this in `tests/pricing.test.ts`). So I store all money as integer poisha and round with integer maths in `percentOf()` and `divRoundHalfUp()` in `src/engine/money.ts`.

By hand for TC-06: the subtotal is 1,659.50 and C2 takes 150.00 off, so the discounted subtotal is 1,509.50 = 150,950 poisha. VAT = 150,950 × 5 / 100 = 7,547.5 poisha, and half-up makes it 7,548 poisha = **75.48 BDT**. Payable = 1,509.50 + 75.48 = 1,584.98, rounded half-up to whole BDT = **1,585**.

## ✋ C2 — Questions the bot supports and the function behind each

All functions are in `src/engine/stats.ts`. They take the latest orders array, so a new checkout shows up in the next answer.

| Question                       | Function                 | Input                        | Output                                                            |
| ------------------------------ | ------------------------ | ---------------------------- | ----------------------------------------------------------------- |
| How many orders?               | `countOrders`            | optional `date` (YYYY-MM-DD) | `{ count, date }`                                                 |
| Total revenue                  | `totalRevenue`           | optional `date`              | `{ poisha, bdt, date }`                                           |
| Best-selling option            | `bestSellingOption`      | optional `groupId`           | `{ optionId, name, units, ties }` (units = line qty × option qty) |
| Revenue by payment method      | `revenueByPaymentMethod` | none                         | `{ card, bkash, cash }` in BDT                                    |
| Average order value            | `averageOrderValue`      | none                         | `{ bdt, orders }`                                                 |
| How many orders got the coupon | `couponUsage`            | none                         | `{ entered, applied, appliedIds, notApplied[{id, reason}] }`      |
| Orders on a date               | `ordersOnDate`           | `date` (YYYY-MM-DD, Dhaka)   | `{ date, count, ids, revenueBdt }`                                |
| Anything the data can't answer | `unsupportedQuestion`    | `topic`                      | `{ supported: false, reason }`                                    |

## ◆ D1 — Another tab takes the last eggs while tab A is editing

The server checks stock again when tab A saves, because the server is the only place that knows the real stock. If tab B already took the eggs, the save fails with a 409 and the list of shortages, for example "Short: 2 egg". Tab A keeps everything the user typed in the builder, shows the shortage message and refreshes the stock numbers. Nothing is reserved for the failed save, because the swap is all or nothing. The user can lower the eggs or remove something and save again, without starting over.

## ◆ D2 — When the price is locked

I lock the price at checkout, using the server time at the moment of payment. Before that, the cart always shows a live price. TC-06 and TC-07 need this: the same cart costs 1,585 at 10:59:59 and 1,637 at 11:00:00, so the coupon must be checked when the user pays. If I locked the price at Add to Cart, someone could add an item at 10:59 and pay at 2 pm with the morning discount. The checkout panel also shows how long MORNING15 is still valid, so the change at 11:00 is not a surprise.

## ◆ D3 — Reservation expires while the user is editing

When the reservation expires, its stock goes back to the shop, so I cannot save the edit onto the old item. I keep the user's unsaved changes in the builder and show: "Your reservation expired. Your changes are kept." The Save button becomes "Add as new item", which reserves again from the current stock. If something is now short, they see the normal "Short: …" message. The old item stays in the cart as read-only, so they can remove it.

## ◆ D4 — Who creates the order id and timestamp, and stopping a double-click on Pay

The server creates the order id and `createdAt`. The browser clock is 90 seconds behind the server and could be wrong on any device, and the coupon depends on this time. The Pay button sends an idempotency key, and the server remembers it. If the same key arrives again, it returns the same order instead of making a new one. I also disable the Pay button while the request is running, but the server check is the real protection. TC-16 tests that two fast clicks make exactly one order and don't release the sold stock again.

## ◆ D5 — "Who is our best customer?"

Orders don't store any customer, so no tool can answer this. The system instruction tells Gemini to answer only from tool results and never invent numbers or names. When no tool fits, the bot says the data has no customer information and lists the questions it can answer, such as revenue by payment method. Gemini never sees the raw orders, only the result of one function, so it has no names to make up. TC-20 checks this with a mocked Gemini.

## ◆ D6 — JSON shape of a stored order

```json
{
  "id": "ORD-1006",
  "createdAt": "2026-11-22T13:10:00+06:00",
  "source": "seed",
  "paymentMethod": "card",
  "currency": "BDT",
  "moneyUnit": "poisha",
  "lines": [
    {
      "qty": 1,
      "options": { "croissant": 1, "fried": 2, "tofu": 1, "cheese": 2 },
      "unitSubtotal": 49000,
      "itemDiscounts": [],
      "unitPrice": 49000,
      "lineTotal": 49000
    }
  ],
  "coupon": {
    "code": "MORNING15",
    "applied": false,
    "reason": "Only valid before 11:00 (Asia/Dhaka)"
  },
  "totals": {
    "subtotal": 116950,
    "cartDiscount": null,
    "discountedSubtotal": 116950,
    "vat": 5848,
    "payable": 122800
  },
  "payableBDT": 1228
}
```

All money is in integer poisha, for the same reason as C1, and `moneyUnit` says so in the file. I store the computed totals with each order, so old orders don't change if prices or promotions change later. `coupon` is `null` when no code was typed. When a code was typed but not used, I store it with `applied: false` and the reason. ORD-1006 is the real example: it has MORNING15, but it was placed at 13:10. `source` tells seed orders apart from new checkouts, and `payableBDT` is there so a person can read the file easily.
