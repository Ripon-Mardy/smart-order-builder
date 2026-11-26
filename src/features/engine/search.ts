import type { Menu, MenuGroup, Selection } from "../../types/menu";
import type { Promotions } from "../../types/promotions";
import { validate } from "./validate";
import { priceUnit } from "./pricing";

const upperBound = (group: MenuGroup, menu: Menu): number => {
  const overrideMaxes = menu.rules
    .filter((r) => r.type === "overrideLimit" && r.targetGroupId === group.id)
    .map((r) => (r.type === "overrideLimit" ? r.max : 0));
  const candidates = [group.max, ...overrideMaxes].filter(
    (m): m is number => m !== undefined,
  );
  if (candidates.length > 0) return Math.max(...candidates);

  return group.maxPerOption !== undefined
    ? group.maxPerOption * group.options.length
    : group.min;
};

const groupSelections = (group: MenuGroup, menu: Menu): Selection[] => {
  const limit = upperBound(group, menu);
  const perOption = group.maxPerOption ?? limit;
  const results: Selection[] = [];

  const assign = (index: number, current: Selection, total: number) => {
    if (index === group.options.length) {
      const distinct = Object.keys(current).length;
      const stepOk = group.step === undefined || total % group.step === 0;
      const distinctOk =
        group.maxDistinct === undefined || distinct <= group.maxDistinct;
      if (total >= group.min && stepOk && distinctOk)
        results.push({ ...current });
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
  validCount: number;
}

export const cheapestValidConfiguration = (
  menu: Menu,
  promos: Promotions,
): SearchResult | null => {
  const perGroup = menu.groups.map((g) => groupSelections(g, menu));
  let best: SearchResult | null = null;
  let validCount = 0;

  const combine = (index: number, current: Selection) => {
    if (index === perGroup.length) {
      if (validate(current, menu.groups, menu.rules).length > 0) return;
      validCount += 1;
      const { unitPrice } = priceUnit(current, menu, promos);
      if (best === null || unitPrice < best.unitPrice)
        best = { options: current, unitPrice, validCount: 0 };
      return;
    }
    for (const selection of perGroup[index])
      combine(index + 1, { ...current, ...selection });
  };

  combine(0, {});
  return best === null ? null : { ...(best as SearchResult), validCount };
};
