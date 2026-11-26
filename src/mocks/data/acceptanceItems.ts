import type { Selection } from "../../types/menu";

export const itemA: Selection = {
  toast: 1,
  scrambled: 2,
  sausage: 1,
  ketchup: 1,
};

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

export const itemC: Selection = {
  paratha: 1,
  fried: 2,
  tofu: 1,
  cheese: 2,
  beans: 1,
  mushroom: 1,
  chili: 1,
};

export const itemBMoreOmelette: Selection = { ...itemB, omelette: 3, fried: 1 };

export const itemBMoreFried: Selection = { ...itemB, omelette: 1, fried: 3 };
