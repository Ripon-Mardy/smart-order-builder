export interface MenuOption {
  id: string;
  name: string;

  price: number;
  image: string;
  ingredients?: Record<string, number>;
}

export interface MenuGroup {
  id: string;
  name: string;
  min: number;
  max?: number;
  step?: number;
  maxDistinct?: number;
  maxPerOption?: number;
  options: MenuOption[];
}

interface BaseRule {
  id: string;
  triggerOptionId: string;
}

export interface RequiresRule extends BaseRule {
  type: "requires";
  requiredOptionIds: string[];
}

export interface ExcludesRule extends BaseRule {
  type: "excludes";
  excludedOptionIds: string[];
}

export interface OverrideLimitRule extends BaseRule {
  type: "overrideLimit";
  targetGroupId: string;
  max: number;
}

export type MenuRule = RequiresRule | ExcludesRule | OverrideLimitRule;

export interface Menu {
  id: string;
  name: string;
  eyebrow?: string;
  tagline?: string;

  basePrice: number;
  currency: string;

  timeZone: string;

  maxItemQuantity: number;

  reservationMinutes: number;
  groups: MenuGroup[];
  rules: MenuRule[];
}

export interface Ingredient {
  id: string;

  name: string;
  stock: number;
}

export type Selection = Record<string, number>;

export interface Violation {
  groupId?: string;
  ruleId?: string;
  message: string;
}
