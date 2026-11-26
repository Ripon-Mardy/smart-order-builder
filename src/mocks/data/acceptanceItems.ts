import type { Selection } from "../../types/menu";

// The brief's item definitions, shared by the acceptance tests and `npm run answers`.

/** A = Toast, Scrambled ×2, Chicken Sausage ×1, Ketchup */
export const itemA: Selection = { toast: 1, scrambled: 2, sausage: 1, ketchup: 1 };

/** B = Croissant, Omelette ×2, Fried ×2, Chicken Sausage, Beef Bacon, Hash Brown, Mushroom, Hollandaise */
export const itemB: Selection = {
  croissant: 1,
  omelette: 2,
  fried: 2,
  sausage: 1,
  bacon: 1,
  hashbrown: 1,
  mushroom: 1,
  hollandaise: 1,
};

/** C = Paratha, Fried ×2, Tofu, Cheese ×2, Baked Beans, Mushroom, Chili */
export const itemC: Selection = {
  paratha: 1,
  fried: 2,
  tofu: 1,
  cheese: 2,
  beans: 1,
  mushroom: 1,
  chili: 1,
};

/** B edited for TC-09: Omelette ×3 + Fried ×1 */
export const itemBMoreOmelette: Selection = { ...itemB, omelette: 3, fried: 1 };

/** B edited for TC-10: Omelette ×1 + Fried ×3 */
export const itemBMoreFried: Selection = { ...itemB, omelette: 1, fried: 3 };
