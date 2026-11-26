import type {
  MenuGroup,
  MenuOption,
  MenuRule,
  OverrideLimitRule,
  Selection,
  Violation,
} from "../../types/menu";

const getSelectedIds = (selection: Selection): Set<string> =>
  new Set(
    Object.entries(selection)
      .filter(([, quantity]) => quantity > 0)
      .map(([id]) => id),
  );

const optionName = (groups: MenuGroup[], id: string): string =>
  groups.flatMap((g) => g.options).find((o: MenuOption) => o.id === id)?.name ??
  id;

const namesJoined = (groups: MenuGroup[], ids: string[]): string =>
  ids.map((id) => optionName(groups, id)).join(" or ");

const activeOverride = (
  group: MenuGroup,
  rules: MenuRule[],
  selectedIds: Set<string>,
): OverrideLimitRule | undefined =>
  rules.find(
    (rule): rule is OverrideLimitRule =>
      rule.type === "overrideLimit" &&
      rule.targetGroupId === group.id &&
      selectedIds.has(rule.triggerOptionId),
  );

export const getEffectiveMax = (
  group: MenuGroup,
  rules: MenuRule[],
  selectedIds: Set<string>,
): number | undefined =>
  activeOverride(group, rules, selectedIds)?.max ?? group.max;

const allowedTotalText = (
  group: MenuGroup,
  max: number | undefined,
): string => {
  const range =
    max === undefined ? `at least ${group.min}` : `${group.min}–${max}`;
  return group.step && group.step > 1
    ? `${range} in steps of ${group.step}`
    : range;
};

const totalIsAllowed = (
  total: number,
  group: MenuGroup,
  max: number | undefined,
): boolean =>
  total >= group.min &&
  (max === undefined || total <= max) &&
  (group.step === undefined || total % group.step === 0);

const totalViolation = (
  group: MenuGroup,
  selection: Selection,
  rules: MenuRule[],
  selectedIds: Set<string>,
  groups: MenuGroup[],
): Violation | null => {
  const total = group.options.reduce(
    (sum, o) => sum + (selection[o.id] ?? 0),
    0,
  );
  const override = activeOverride(group, rules, selectedIds);
  const max = override?.max ?? group.max;
  if (totalIsAllowed(total, group, max)) return null;
  const because = override
    ? ` when ${optionName(groups, override.triggerOptionId)} is selected`
    : "";
  return {
    groupId: group.id,
    message: `${group.name} total must be ${allowedTotalText(group, max)}${because} (now ${total})`,
  };
};

const distinctViolation = (
  group: MenuGroup,
  selection: Selection,
): Violation | null => {
  if (group.maxDistinct === undefined) return null;
  const distinct = group.options.filter(
    (o) => (selection[o.id] ?? 0) > 0,
  ).length;
  return distinct > group.maxDistinct
    ? {
        groupId: group.id,
        message: `${group.name} allows at most ${group.maxDistinct} different options`,
      }
    : null;
};

const perOptionViolations = (
  group: MenuGroup,
  selection: Selection,
): Violation[] => {
  const limit = group.maxPerOption;
  if (limit === undefined) return [];
  return group.options
    .filter((o) => (selection[o.id] ?? 0) > limit)
    .map((o) => ({
      groupId: group.id,
      message: `${o.name} allows at most ${limit} per item`,
    }));
};

export const validateGroupLimits = (
  selection: Selection,
  groups: MenuGroup[],
  rules: MenuRule[],
  selectedIds: Set<string>,
): Violation[] => {
  const violations: Violation[] = [];
  for (const group of groups) {
    const total = totalViolation(group, selection, rules, selectedIds, groups);
    if (total) violations.push(total);
    const distinct = distinctViolation(group, selection);
    if (distinct) violations.push(distinct);
    violations.push(...perOptionViolations(group, selection));
  }
  return violations;
};

export const validateRequiresRules = (
  rules: MenuRule[],
  selectedIds: Set<string>,
  groups: MenuGroup[],
): Violation[] => {
  const violations: Violation[] = [];
  for (const rule of rules) {
    if (rule.type !== "requires" || !selectedIds.has(rule.triggerOptionId))
      continue;
    if (rule.requiredOptionIds.some((id) => selectedIds.has(id))) continue;
    violations.push({
      ruleId: rule.id,
      message: `${optionName(groups, rule.triggerOptionId)} requires ${namesJoined(groups, rule.requiredOptionIds)}`,
    });
  }
  return violations;
};

export const validateExcludesRules = (
  rules: MenuRule[],
  selectedIds: Set<string>,
  groups: MenuGroup[],
): Violation[] => {
  const violations: Violation[] = [];
  for (const rule of rules) {
    if (rule.type !== "excludes" || !selectedIds.has(rule.triggerOptionId))
      continue;
    const conflicts = rule.excludedOptionIds.filter((id) =>
      selectedIds.has(id),
    );
    if (conflicts.length === 0) continue;
    violations.push({
      ruleId: rule.id,
      message: `${optionName(groups, rule.triggerOptionId)} can't be combined with ${namesJoined(groups, conflicts)}`,
    });
  }
  return violations;
};

export const validate = (
  selection: Selection,
  groups: MenuGroup[],
  rules: MenuRule[],
): Violation[] => {
  const selectedIds = getSelectedIds(selection);
  return [
    ...validateGroupLimits(selection, groups, rules, selectedIds),
    ...validateRequiresRules(rules, selectedIds, groups),
    ...validateExcludesRules(rules, selectedIds, groups),
  ];
};
