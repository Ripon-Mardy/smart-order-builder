import type { Menu } from "../../types/menu";

const img = (groupId: string, optionId: string) =>
  `/images/${groupId}/${optionId}.svg`;

export const menu: Menu = {
  id: "build-your-breakfast",
  name: "Build Your Breakfast",
  eyebrow: "Morning Kitchen",
  tagline: "Build your perfect breakfast, one step at a time.",
  basePrice: 250,
  currency: "BDT",

  groups: [
    {
      id: "bread",
      name: "Bread",
      min: 1,
      max: 1,
      options: [
        { id: "toast", name: "Toast", price: 0, image: img("bread", "toast"), stock: 19 },
        { id: "paratha", name: "Paratha", price: 20, image: img("bread", "paratha"), stock: 10 },
        { id: "croissant", name: "Croissant", price: 60, image: img("bread", "croissant"), stock: 2 },
      ],
    },

    {
      id: "eggs",
      name: "Eggs",
      min: 2,
      max: 6,
      step: 2,
      options: [
        { id: "fried", name: "Fried", price: 30, image: img("eggs", "fried"), stock: 10 },
        { id: "scrambled", name: "Scrambled", price: 35, image: img("eggs", "scrambled"), stock: 10 },
        { id: "omelette", name: "Omelette", price: 70, image: img("eggs", "omelette"), stock: 5 },
      ],
    },

    {
      id: "protein",
      name: "Protein",
      min: 1,
      max: 3,
      options: [
        { id: "chicken-sausage", name: "Chicken Sausage", price: 60, image: img("protein", "chicken-sausage") },
        { id: "beef-bacon", name: "Beef Bacon", price: 90, image: img("protein", "beef-bacon") },
        { id: "tofu", name: "Tofu", price: 50, image: img("protein", "tofu") },
      ],
    },

    {
      id: "extras",
      name: "Extras",
      min: 0,
      max: 4,
      options: [
        { id: "hash-brown", name: "Hash Brown", price: 40, image: img("extras", "hash-brown") },
        { id: "mushroom", name: "Mushroom", price: 30, image: img("extras", "mushroom") },
        { id: "baked-beans", name: "Baked Beans", price: 25, image: img("extras", "baked-beans") },
        { id: "cheese", name: "Cheese", price: 35, image: img("extras", "cheese") },
      ],
    },

    {
      id: "sauce",
      name: "Sauce",
      min: 0,
      maxDistinct: 2,
      maxPerOption: 1,
      options: [
        { id: "ketchup", name: "Ketchup", price: 0, image: img("sauce", "ketchup") },
        { id: "hollandaise", name: "Hollandaise", price: 25, image: img("sauce", "hollandaise") },
        { id: "chili", name: "Chili", price: 10, image: img("sauce", "chili") },
      ],
    },
  ],

  rules: [
    {
      id: "R1",
      type: "requires",
      triggerOptionId: "hollandaise",
      requiredOptionIds: ["scrambled", "omelette"],
    },
    {
      id: "R2",
      type: "excludes",
      triggerOptionId: "tofu",
      excludedOptionIds: ["chicken-sausage", "beef-bacon"],
    },
    {
      id: "R3",
      type: "overrideLimit",
      triggerOptionId: "croissant",
      targetGroupId: "extras",
      max: 2,
    },
    {
      id: "R4",
      type: "excludes",
      triggerOptionId: "chili",
      excludedOptionIds: ["hollandaise"],
    },
  ],
};
