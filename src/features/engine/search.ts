import type { Menu, MenuGroup, Selection } from "../../types/menu";
import type { Promotions } from "../../types/promotions";
import { validate } from "./validate";
import { priceUnit } from "./pricing";

/**
 * Exhaustive search for the cheapest valid item. Generic: it only reads the
 * menu's groups, rules and the promotions, so a different fixture works too.
 */

/** Highest total a group could ever reach: its max, any override's max, or what its per-option cap allows. */
const upperBound = (group: MenuGroup, menu: Menu): number => {
  const overrideMaxes = menu.rules
    .filter((r) => r.type === "overrideLimit" && r.targetGroupId === group.id)
    .map((r) => (r.type === "overrideLimit" ? r.max : 0));
  const candidates = [group.max, ...overrideMaxes].filter((m): m is number => m !== undefined);
  if (candidates.length > 0) return Math.max(...candidates);
  // No max at all: the per-option cap bounds it; otherwise more units only cost more, so stop at min.
  return group.maxPerOption !== undefined ? group.maxPerOption * group.options.length : group.min;
};

/** Every quantity map for one group that respects the group's own limits. */
const groupSelections = (group: MenuGroup, menu: Menu): Selection[] => {
  const limit = upperBound(group, menu);
  const perOption = group.maxPerOption ?? limit;
  const results: Selection[] = [];

  /** Assign a qty to option `index`, then recurse to the next option. */
  const assign = (index: number, current: Selection, total: number) => {
    if (index === group.options.length) {
      const distinct = Object.keys(current).length;
      const stepOk = group.step === undefined || total % group.step === 0;
      const distinctOk = group.maxDistinct === undefined || distinct <= group.maxDistinct;
      if (total >= group.min && stepOk && distinctOk) results.push({ ...current });
      return;
    }
    const option = group.options[index];
    for (let qty = 0; qty <= Math.min(perOption, limit - total); qty++) {
      const next = qty > 0 ? { ...current, [option.id]: qty } : current;
      assign(index + 1, next, total + qty);
    }
  };

  assign(0, {}, 0);
  return results;
};

export interface SearchResult {
  options: Selection;
  unitPrice: number;
  /** How many valid configurations were priced. */
  validCount: number;
}

/** Try every combination of group selections; keep the cheapest one with no violations. */
export const cheapestValidConfiguration = (menu: Menu, promos: Promotions): SearchResult | null => {
  const perGroup = menu.groups.map((g) => groupSelections(g, menu));
  let best: SearchResult | null = null;
  let validCount = 0;

  /** Combine group `index` with what's chosen so far. */
  const combine = (index: number, current: Selection) => {
    if (index === perGroup.length) {
      if (validate(current, menu.groups, menu.rules).length > 0) return;
      validCount += 1;
      const { unitPrice } = priceUnit(current, menu, promos);
      if (best === null || unitPrice < best.unitPrice) best = { options: current, unitPrice, validCount: 0 };
      return;
    }
    for (const selection of perGroup[index]) combine(index + 1, { ...current, ...selection });
  };

  combine(0, {});
  return best === null ? null : { ...(best as SearchResult), validCount };
};
