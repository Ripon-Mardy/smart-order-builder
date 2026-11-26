import type {
  MenuGroup,
  MenuRule,
  OverrideLimitRule,
  Selection,
  Violation,
} from "../../types/menu";

export const validate = (
  selection: Selection,
  groups: MenuGroup[],
  rules: MenuRule[],
): Violation[] => {
  const violations: Violation[] = [];

  const selectedIds = new Set(
    Object.entries(selection)
      .filter(([, quantity]) => quantity > 0)
      .map(([id]) => id),
  );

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

    // if (group.max !== undefined && total > group.max) {
    //   violations.push({
    //     groupId: group.id,
    //     message: `${group.name} allows at most ${group.max} selection(s)`,
    //   });
    // }

    // Find an active override limit for this group.
    const activeOverride = rules.find(
      (rule): rule is OverrideLimitRule =>
        rule.type === "overrideLimit" &&
        rule.targetGroupId === group.id &&
        selectedIds.has(rule.triggerOptionId),
    );

    // Calculate the effective maximum.
    const effectiveMax = activeOverride ? activeOverride.max : group.max;

    // Validate the effective maximum.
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

    // validate maximum distinct options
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

  // rule validation
  for (const rule of rules) {
    if (rule.type !== "requires") {
      continue;
    }

    if (!selectedIds.has(rule.triggerOptionId)) {
      continue;
    }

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

  // validate excludes rules
  for (const rule of rules) {
    if (rule.type !== "excludes") {
      continue;
    }

    const triggerSelected = selectedIds.has(rule.triggerOptionId);

    if (!triggerSelected) {
      continue;
    }

    const conflictingOptionsId = rule.excludedOptionIds.filter((id) =>
      selectedIds.has(id),
    );

    if (conflictingOptionsId.length > 0) {
      violations.push({
        ruleId: rule.id,
        message: `${rule.triggerOptionId} cannot be combined with ${conflictingOptionsId.join(",")}`,
      });
    }
  }

  return violations;
};
