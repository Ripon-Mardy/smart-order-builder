export interface MenuOption {
  id: string;
  name: string;
  /** Price in poisha (1 BDT = 100 poisha). */
  price: number;
  image: string;
  /** Ingredient id → units used per option unit. Omitted = unlimited. */
  ingredients?: Record<string, number>;
  /** @deprecated legacy per-option stock; removed once the builder reads ingredient stock. */
  stock?: number;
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
  /** Base price of one item in poisha. */
  basePrice: number;
  currency: string;
  /** IANA zone used for coupon windows and order dates, e.g. "Asia/Dhaka". */
  timeZone: string;
  /** Largest quantity of one cart line. */
  maxItemQuantity: number;
  /** How long a cart line holds its ingredients. */
  reservationMinutes: number;
  groups: MenuGroup[];
  rules: MenuRule[];
}

export interface Ingredient {
  id: string;
  /** Singular name used in messages: "Short: 2 egg". */
  name: string;
  stock: number;
}

export type Selection = Record<string, number>;

export interface Violation {
  groupId?: string;
  ruleId?: string;
  message: string;
}
