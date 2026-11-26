export type Selection = Record<string, number>;

export interface ValidationOption {
  id: string;
  name: string;
}

export interface ValidationGroup {
  id: string;
  name: string;
  min: number;
  max?: number;
  step?: number;
  maxDistinct?: number;
  maxPerOption?: number;
  options: ValidationOption[];
}

export type Rule =
  | {
      id: string;
      type: "requires";
      triggerOptionId: string;
      requiredOptionIds: string[];
      groupId: string;
      message: string;
    }
  | {
      id: string;
      type: "excludes";
      triggerOptionId: string;
      excludedOptionIds: string[];
      groupId: string;
      message: string;
    }
  | {
      id: string;
      type: "overrideLimit";
      triggerOptionId: string;
      targetGroupId: string;
      max: number;
      message: string;
    };

export interface Violation {
  id: string;
  groupId: string;
  message: string;
}
