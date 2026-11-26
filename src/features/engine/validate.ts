import type {
  MenuGroup,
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

const getEffectiveMax = (
  group: MenuGroup,
  rules: MenuRule[],
  selectedIds: Set<string>,
): number | undefined => {
  const activeOverride = rules.find(
    (rule): rule is OverrideLimitRule =>
      rule.type === "overrideLimit" &&
      rule.targetGroupId === group.id &&
      selectedIds.has(rule.triggerOptionId),
  );

  return activeOverride ? activeOverride.max : group.max;
};

export const validateGroupLimits = (
  selection: Selection,
  groups: MenuGroup[],
  rules: MenuRule[],
  selectedIds: Set<string>,
): Violation[] => {
  const violations: Violation[] = [];

  for (const group of groups) {
    const total = group.options.reduce(
      (sum, option) => sum + (selection[option.id] ?? 0),
      0,
    );

    if (total < group.min) {
      violations.push({
        groupId: group.id,
        message: `${group.name} requires at least ${group.min} selections(s)`,
      });
    }

    const effectiveMax = getEffectiveMax(group, rules, selectedIds);

    if (effectiveMax !== undefined && total > effectiveMax) {
      violations.push({
        groupId: group.id,
        message: `${group.name} allows at most ${effectiveMax} selection(s).`,
      });
    }

    if (group.step !== undefined && total % group.step !== 0) {
      violations.push({
        groupId: group.id,
        message: `${group.name} quantity must be in steps of ${group.step}`,
      });
    }

    if (group.maxDistinct !== undefined) {
      const distinctCount = group.options.filter(
        (option) => (selection[option.id] ?? 0) > 0,
      ).length;

      if (distinctCount > group.maxDistinct) {
        violations.push({
          groupId: group.id,
          message: `${group.name} allows at most ${group.maxDistinct} different options`,
        });
      }
    }

    if (group.maxPerOption !== undefined) {
      for (const option of group.options) {
        const quantity = selection[option.id] ?? 0;

        if (quantity > group.maxPerOption) {
          violations.push({
            groupId: group.id,
            message: `${option.name} allows at most ${group.maxPerOption} units`,
          });
        }
      }
    }
  }

  return violations;
};

export const validateRequiresRules = (
  rules: MenuRule[],
  selectedIds: Set<string>,
): Violation[] => {
  const violations: Violation[] = [];

  for (const rule of rules) {
    if (rule.type !== "requires") continue;
    if (!selectedIds.has(rule.triggerOptionId)) continue;

    const hasRequiredOption = rule.requiredOptionIds.some((id) =>
      selectedIds.has(id),
    );

    if (!hasRequiredOption) {
      violations.push({
        ruleId: rule.id,
        message: `${rule.triggerOptionId} requires at least one of: ${rule.requiredOptionIds.join(",")}`,
      });
    }
  }

  return violations;
};

export const validateExcludesRules = (
  rules: MenuRule[],
  selectedIds: Set<string>,
): Violation[] => {
  const violations: Violation[] = [];

  for (const rule of rules) {
    if (rule.type !== "excludes") continue;
    if (!selectedIds.has(rule.triggerOptionId)) continue;

    const conflictingOptionIds = rule.excludedOptionIds.filter((id) =>
      selectedIds.has(id),
    );

    if (conflictingOptionIds.length > 0) {
      violations.push({
        ruleId: rule.id,
        message: `${rule.triggerOptionId} cannot be combined with ${conflictingOptionIds.join(",")}`,
      });
    }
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
    ...validateRequiresRules(rules, selectedIds),
    ...validateExcludesRules(rules, selectedIds),
  ];
};
