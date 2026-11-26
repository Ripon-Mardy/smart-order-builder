import type { Ingredient, Menu, MenuOption, Selection } from "../../types/menu";

export type IngredientCounts = Record<string, number>;

export interface Shortage {
  ingredientId: string;
  name: string;

  short: number;
}

const allOptions = (menu: Menu): MenuOption[] =>
  menu.groups.flatMap((g) => g.options);

export const ingredientsFor = (
  options: Selection,
  qty: number,
  menu: Menu,
): IngredientCounts => {
  const needed: IngredientCounts = {};
  for (const option of allOptions(menu)) {
    const optionQty = options[option.id] ?? 0;
    if (optionQty <= 0 || !option.ingredients) continue;
    for (const [ingredientId, perUnit] of Object.entries(option.ingredients)) {
      needed[ingredientId] =
        (needed[ingredientId] ?? 0) + perUnit * optionQty * qty;
    }
  }
  return needed;
};

export const addCounts = (
  a: IngredientCounts,
  b: IngredientCounts,
): IngredientCounts => {
  const sum: IngredientCounts = { ...a };
  for (const [id, units] of Object.entries(b)) sum[id] = (sum[id] ?? 0) + units;
  return sum;
};

export const subtractCounts = (
  a: IngredientCounts,
  b: IngredientCounts,
): IngredientCounts => {
  const rest: IngredientCounts = { ...a };
  for (const [id, units] of Object.entries(b))
    rest[id] = (rest[id] ?? 0) - units;
  return rest;
};

export const stockCounts = (ingredients: Ingredient[]): IngredientCounts =>
  Object.fromEntries(ingredients.map((i) => [i.id, i.stock]));

export const findShortages = (
  needed: IngredientCounts,
  available: IngredientCounts,
  ingredients: Pick<Ingredient, "id" | "name">[],
): Shortage[] =>
  ingredients
    .map((ing) => ({
      ingredientId: ing.id,
      name: ing.name,
      short: (needed[ing.id] ?? 0) - (available[ing.id] ?? 0),
    }))
    .filter((s) => s.short > 0);

export const formatShortages = (shortages: Shortage[]): string =>
  `Short: ${shortages.map((s) => `${s.short} ${s.name}`).join(", ")}`;

export const remainingUnits = (
  option: MenuOption,
  current: Selection,
  qty: number,
  available: IngredientCounts,
  menu: Menu,
): number => {
  if (!option.ingredients || Object.keys(option.ingredients).length === 0)
    return Infinity;
  const usedByBuild = ingredientsFor(current, qty, menu);
  let fits = Infinity;
  for (const [ingredientId, perUnit] of Object.entries(option.ingredients)) {
    const free =
      (available[ingredientId] ?? 0) - (usedByBuild[ingredientId] ?? 0);
    fits = Math.min(fits, Math.floor(free / (perUnit * qty)));
  }
  return Math.max(0, fits);
};

export const maxCopies = (
  options: Selection,
  available: IngredientCounts,
  menu: Menu,
): { copies: number; limitedBy: string | null } => {
  const perItem = ingredientsFor(options, 1, menu);
  let copies = Infinity;
  let limitedBy: string | null = null;
  for (const [ingredientId, units] of Object.entries(perItem)) {
    const fits = Math.floor((available[ingredientId] ?? 0) / units);
    if (fits < copies) {
      copies = fits;
      limitedBy = ingredientId;
    }
  }
  return { copies, limitedBy };
};
