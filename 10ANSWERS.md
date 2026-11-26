# ANSWERS.md

Every answer below is printed by our own engine, not calculated by hand. The hand working is shown only to explain the steps.

```bash
npm run answers   # runs scripts/answers.ts → prints Q1–Q8 with working
npm test          # the same values are asserted in tests/*.test.ts
```

Money is computed in integer poisha (1 BDT = 100 poisha). Every percentage rounds half-up to the poisha, and only the final payable is rounded half-up to whole BDT.

Items used below:

- **A** = Toast, Scrambled ×2, Chicken Sausage, Ketchup → **380.00 BDT** per unit
- **B** = Croissant, Omelette ×2, Fried ×2, Chicken Sausage, Beef Bacon, Hash Brown, Mushroom, Hollandaise → **679.50 BDT**
- **C** = Paratha, Fried ×2, Tofu, Cheese ×2, Baked Beans, Mushroom, Chili → **490.00 BDT**

---

## Q1. Maximum number of item C from an empty cart

**Answer: 2 items. Cheese limits it.**

One C uses: paratha 1, egg 2, tofu 1, cheese 2, baked beans 1, mushroom 1 (Chili uses no stock).

| Ingredient  | Stock | Per C | Max C |
| ----------- | ----- | ----- | ----- |
| egg         | 10    | 2     | 5     |
| cheese      | 4     | 2     | **2** |
| tofu        | 5     | 1     | 5     |
| paratha     | 10    | 1     | 10    |
| baked beans | 8     | 1     | 8     |
| mushroom    | 6     | 1     | 6     |

A third C fails with `Short: 2 cheese`.

Printed by: `npm run answers` (Q1 adds C one at a time and calls `shortages()` until it fails).

---

## Q2. Cheapest valid configuration

**Answer: Toast + Fried ×2 + Tofu = 360.00 BDT**

Working: 250 base + Toast 0 + Fried 2 × 30 + Tofu 50 = 360.00. No extras and no sauce, so no promotion applies.

Printed by: `npm run answers`. The script tries every combination the group limits allow, keeps only those where `validate()` returns no violations, and prices each one with `priceUnit()`. The cheapest is not hardcoded.

---

## Q3. Cart = A ×3, at 10:30 and at 11:30 (coupon MORNING15 entered)

Subtotal = 380.00 × 3 = **1,140.00 BDT** (114,000 poisha).

### At 10:30 (Asia/Dhaka server time)

| Step                    | Working                                                                                 | Result              |
| ----------------------- | --------------------------------------------------------------------------------------- | ------------------- |
| C1 (100 off if ≥ 1,200) | 1,140.00 < 1,200.00 → not eligible                                                      | —                   |
| C2 (MORNING15)          | 10:30 is before 11:00 → valid. 15% × 114,000 = 17,100 poisha = 171.00, capped at 150.00 | 150.00              |
| Chosen discount         | Only C2 is eligible                                                                     | **C2 −150.00**      |
| Discounted subtotal     | 114,000 − 15,000                                                                        | 99,000 = **990.00** |
| VAT 5%                  | 99,000 × 5 / 100 = 4,950                                                                | **49.50**           |
| Payable                 | 990.00 + 49.50 = 1,039.50 → half-up                                                     | **1,040 BDT**       |

### At 11:30

| Step                | Working                              | Result        |
| ------------------- | ------------------------------------ | ------------- |
| C1                  | 1,140.00 < 1,200.00 → not eligible   | —             |
| C2                  | 11:30 is not before 11:00 → rejected | —             |
| Chosen discount     | Nothing eligible                     | **none**      |
| Discounted subtotal | 114,000 − 0                          | **1,140.00**  |
| VAT 5%              | 114,000 × 5 / 100 = 5,700            | **57.00**     |
| Payable             | 1,140.00 + 57.00 = 1,197.00          | **1,197 BDT** |

Printed by: `npm run answers` (Q3 section).

---

## Q4. After TC-10, payable at 11:30

TC-10 edits B to Omelette ×1 + Fried ×3. The cart is then B′ ×1 + C ×2.

| Step                | Working                                                                                           | Result         |
| ------------------- | ------------------------------------------------------------------------------------------------- | -------------- |
| B′ unit             | 250 + 60 + 70 + 90 + 60 + 90 + 40 + 30 + 25 = 715.00. Eggs 4 units, protein 2 → combo 10% = 71.50 | **643.50**     |
| C ×2                | 490.00 × 2                                                                                        | 980.00         |
| Subtotal            | 643.50 + 980.00                                                                                   | **1,623.50**   |
| Discount            | No coupon valid at 11:30. 1,623.50 ≥ 1,200 → C1                                                   | **C1 −100.00** |
| Discounted subtotal |                                                                                                   | 1,523.50       |
| VAT 5%              | 152,350 × 5 / 100 = 7,617.5 → half-up 7,618                                                       | **76.18**      |
| Payable             | 1,523.50 + 76.18 = 1,599.68 → half-up                                                             | **1,600 BDT**  |

Printed by: `npm run answers` (Q4 section).

---

## Q5. Payable of each seed order and total revenue

Each seed order is priced by `priceSeedOrders()` at its own `createdAt` (Asia/Dhaka), using its own `couponCode`.

| Order    | Time         | Payment | Subtotal | Discount  | VAT   | Payable (BDT) |
| -------- | ------------ | ------- | -------- | --------- | ----- | ------------- |
| ORD-1001 | 20 Nov 09:15 | card    | 380.00   | C2 57.00  | 16.15 | **339**       |
| ORD-1002 | 20 Nov 12:40 | bkash   | 679.50   | none      | 33.98 | **713**       |
| ORD-1003 | 21 Nov 10:05 | cash    | 1,360.00 | C2 150.00 | 60.50 | **1,271**     |
| ORD-1004 | 21 Nov 19:30 | card    | 550.00   | none      | 27.50 | **578**       |
| ORD-1005 | 22 Nov 08:50 | bkash   | 970.00   | C2 145.50 | 41.23 | **866**       |
| ORD-1006 | 22 Nov 13:10 | card    | 1,169.50 | none      | 58.48 | **1,228**     |

**Total revenue of all six: 4,995 BDT**

Printed by: `npm run answers` (Q5). Asserted in `tests/stats.test.ts` → "Q5 payable of each seed order".

---

## Q6. Best-selling option (units = line qty × option qty)

**Answer: Fried, 10 units.**

| Order     | Fried units                   |
| --------- | ----------------------------- |
| ORD-1002  | 1 × 2 = 2                     |
| ORD-1003  | 2 × 2 = 4 (the C line, qty 2) |
| ORD-1006  | 1 × 2 + 1 × 2 = 4             |
| **Total** | **10**                        |

Next highest: Scrambled 8 and Chicken Sausage 8.

Printed by: `npm run answers` (calls `bestSellingOption()`). Asserted in `tests/stats.test.ts` → "Q6".

---

## Q7. Payment method with the most revenue

**Answer: card, 2,145 BDT.**

| Method | Orders                                 | Revenue (BDT) |
| ------ | -------------------------------------- | ------------- |
| card   | 1001 + 1004 + 1006 = 339 + 578 + 1,228 | **2,145**     |
| bkash  | 1002 + 1005 = 713 + 866                | 1,579         |
| cash   | 1003                                   | 1,271         |

Printed by: `npm run answers` (calls `revenueByPaymentMethod()`). Asserted in `tests/stats.test.ts` → "Q7".

---

## Q8. How many seed orders actually received MORNING15?

**Answer: 3 orders received it (ORD-1001, ORD-1003, ORD-1005). 4 orders entered the code.**

The rule: C2 (MORNING15) applies only if the order time in Asia/Dhaka is strictly before 11:00, **and** it is larger than C1 (C1 wins a tie).

| Order          | Time  | Code entered | Before 11:00? | C2 amount                                   | C1 amount            | Result                           |
| -------------- | ----- | ------------ | ------------- | ------------------------------------------- | -------------------- | -------------------------------- |
| ORD-1001       | 09:15 | MORNING15    | yes           | 15% × 380.00 = 57.00                        | 0 (380 < 1,200)      | **Applied, −57.00**              |
| ORD-1003       | 10:05 | MORNING15    | yes           | 15% × 1,360.00 = 204.00 → capped **150.00** | 100.00               | **Applied, −150.00** (150 > 100) |
| ORD-1005       | 08:50 | MORNING15    | yes           | 15% × 970.00 = **145.50**                   | 0 (970 < 1,200)      | **Applied, −145.50**             |
| ORD-1006       | 13:10 | MORNING15    | **no**        | rejected                                    | 0 (1,169.50 < 1,200) | **Not applied**                  |
| ORD-1002, 1004 | —     | none         | —             | —                                           | —                    | No code                          |

**The only order with the code but no discount is ORD-1006.** It was placed at 13:10 Dhaka time, after the 11:00 cutoff, so MORNING15 was rejected. It also didn't qualify for C1, because its subtotal of 1,169.50 is below 1,200. So it paid with no discount: 1,169.50 + VAT 58.48 = 1,227.98 → **1,228 BDT**.

The stored order keeps this as:

```json
"coupon": { "code": "MORNING15", "applied": false, "reason": "Only valid before 11:00 (Asia/Dhaka)" }
```

Printed by: `npm run answers` (calls `couponUsage()`). Asserted in `tests/stats.test.ts` → "Q8 MORNING15 applied on 3 orders".
