import type { Promotions } from "../../types/promotions";

// Fixture served by GET /api/menu. Money in poisha; item discounts apply in order.
export const promotions: Promotions = {
  itemDiscounts: [
    { id: "P2", type: "freeCheapest", label: "Every 3rd extra free", groupId: "extras", every: 3 },
    {
      id: "P1",
      type: "percentWhen",
      label: "Combo 10%",
      percent: 10,
      conditions: [
        { groupId: "eggs", minUnits: 4 },
        { groupId: "protein", minUnits: 2 },
      ],
    },
  ],
  cartDiscounts: [
    { id: "C1", type: "flatOverSubtotal", label: "100 off 1,200+", minSubtotal: 120000, amount: 10000 },
    {
      id: "C2",
      type: "coupon",
      label: "MORNING15",
      code: "MORNING15",
      percent: 15,
      cap: 15000,
      validBefore: "11:00",
    },
  ],
  tieWinner: "C1",
  vatPercent: 5,
};
