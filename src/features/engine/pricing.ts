import type { Menu, MenuOption, Selection } from "../../types/menu";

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

const round2 = (n: number) => Math.round(n * 100) / 100;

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
  const comboDiscount = comboMet ? round2(subtotal * COMBO_RATE) : 0;

  return {
    base: menu.basePrice,
    options,
    subtotal,
    extrasCount,
    extrasFreeUnits,
    extrasDiscount,
    comboMet,
    comboDiscount,
    unitPrice: round2(Math.max(0, subtotal - extrasDiscount - comboDiscount)),
  };
};
