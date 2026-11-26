import type { Menu } from "../../types/menu";

export const menu: Menu = {
  id: "build-your-breakfast",
  name: "Build Your Breakfast",
  eyebrow: "Morning Kitchen",
  tagline: "Build your perfect breakfast, one step at a time.",
  basePrice: 25000,
  currency: "BDT",
  timeZone: "Asia/Dhaka",
  maxItemQuantity: 3,
  reservationMinutes: 5,

  groups: [
    {
      id: "bread",
      name: "Bread",
      min: 1,
      max: 1,
      options: [
        {
          id: "toast",
          name: "Toast",
          price: 0,
          image: "/images/bread/toast.svg",
          ingredients: { toast: 1 },
        },
        {
          id: "paratha",
          name: "Paratha",
          price: 2000,
          image: "/images/bread/paratha.svg",
          ingredients: { paratha: 1 },
        },
        {
          id: "croissant",
          name: "Croissant",
          price: 6000,
          image: "/images/bread/croissant.svg",
          ingredients: { croissant: 1 },
        },
      ],
    },

    {
      id: "eggs",
      name: "Eggs",
      min: 2,
      max: 6,
      step: 2,
      options: [
        {
          id: "fried",
          name: "Fried",
          price: 3000,
          image: "/images/eggs/fried.svg",
          ingredients: { egg: 1 },
        },
        {
          id: "scrambled",
          name: "Scrambled",
          price: 3500,
          image: "/images/eggs/scrambled.svg",
          ingredients: { egg: 1 },
        },
        {
          id: "omelette",
          name: "Omelette",
          price: 7000,
          image: "/images/eggs/omelette.svg",
          ingredients: { egg: 2 },
        },
      ],
    },

    {
      id: "protein",
      name: "Protein",
      min: 1,
      max: 3,
      options: [
        {
          id: "sausage",
          name: "Chicken Sausage",
          price: 6000,
          image: "/images/protein/chicken-sausage.svg",
        },
        {
          id: "bacon",
          name: "Beef Bacon",
          price: 9000,
          image: "/images/protein/beef-bacon.svg",
        },
        {
          id: "tofu",
          name: "Tofu",
          price: 5000,
          image: "/images/protein/tofu.svg",
        },
      ],
    },

    {
      id: "extras",
      name: "Extras",
      min: 0,
      max: 4,
      options: [
        {
          id: "hashbrown",
          name: "Hash Brown",
          price: 4000,
          image: "/images/extras/hash-brown.svg",
        },
        {
          id: "mushroom",
          name: "Mushroom",
          price: 3000,
          image: "/images/extras/mushroom.svg",
        },
        {
          id: "beans",
          name: "Baked Beans",
          price: 2500,
          image: "/images/extras/baked-beans.svg",
        },
        {
          id: "cheese",
          name: "Cheese",
          price: 3500,
          image: "/images/extras/cheese.svg",
          ingredients: { cheese: 1 },
        },
      ],
    },

    {
      id: "sauce",
      name: "Sauce",
      min: 0,
      maxDistinct: 2,
      maxPerOption: 1,
      options: [
        {
          id: "ketchup",
          name: "Ketchup",
          price: 0,
          image: "/images/sauce/ketchup.svg",
        },
        {
          id: "hollandaise",
          name: "Hollandaise",
          price: 2500,
          image: "/images/sauce/hollandaise.svg",
        },
        {
          id: "chili",
          name: "Chili",
          price: 1000,
          image: "/images/sauce/chili.svg",
        },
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
      excludedOptionIds: ["sausage", "bacon"],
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
