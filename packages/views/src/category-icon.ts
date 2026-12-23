import type { Category } from "@finances/core";

export const ICON_KEYS = [
  "home",
  "building",
  "utensils",
  "bag",
  "cart",
  "zap",
  "plug",
  "car",
  "bus",
  "taxi",
  "fuel",
  "parking",
  "coffee",
  "droplet",
  "wifi",
  "phone",
  "dumbbell",
  "heart",
  "shirt",
  "laptop",
  "ticket",
  "plane",
  "sparkles",
  "paw",
  "baby",
  "charity",
  "gift",
  "receipt",
  "cash",
  "tax",
  "shield",
  "wallet",
  "percent",
  "plus",
  "swap",
  "card",
  "bank",
  "tv",
  "school",
  "hammer",
  "shapes",
  "other",
  "help",
  "wrench",
  "briefcase",
  "trash",
  "party",
  "sofa",
  "puzzle",
  "smile",
  "activity",
  "scale",
  "wine",
  "coins",
  "tag",
] as const;

export type IconKey = (typeof ICON_KEYS)[number];

const BY_NAME: Record<string, IconKey> = {
  groceries: "cart",
  restaurants: "utensils",
  "coffee shops": "coffee",
  gas: "fuel",
  "public transit": "bus",
  "taxi & ride shares": "taxi",
  "parking & tolls": "parking",
  rent: "home",
  mortgage: "building",
  "gas & electric": "zap",
  utilities: "plug",
  water: "droplet",
  "internet & cable": "wifi",
  internet: "wifi",
  phone: "phone",
  gym: "dumbbell",
  medical: "heart",
  shopping: "bag",
  clothing: "shirt",
  electronics: "laptop",
  "entertainment & recreation": "ticket",
  streaming: "tv",
  "travel & vacation": "plane",
  travel: "plane",
  personal: "sparkles",
  pets: "paw",
  "child care": "baby",
  charity: "charity",
  gifts: "gift",
  "financial fees": "receipt",
  "cash & atm": "cash",
  taxes: "tax",
  insurance: "shield",
  paychecks: "wallet",
  interest: "percent",
  "other income": "plus",
  transfer: "swap",
  "credit card payment": "card",
  "loan repayment": "bank",
  education: "school",
  "home improvement": "hammer",
  miscellaneous: "shapes",
  other: "other",
  uncategorized: "help",
  "auto expenses": "wrench",
  "auto maintenance": "wrench",
  "auto payment": "car",
  "business income": "briefcase",
  garbage: "trash",
  "fun money": "party",
  "furniture & housewares": "sofa",
  "child activities": "puzzle",
  "student loans": "school",
  dentist: "smile",
  fitness: "activity",
  "financial & legal services": "scale",
  "car insurance": "shield",
  check: "receipt",
  "balance adjustments": "scale",
  "restaurants & bars": "utensils",
};

const BY_WORD: [RegExp, IconKey][] = [
  [/\bbars?\b/, "wine"],
  [/\b(business|office|career)\b/, "briefcase"],
  [/\btokens?\b/, "coins"],
];

const byWord = (name: string): IconKey | undefined =>
  BY_WORD.find(([pattern]) => pattern.test(name))?.[1];

const BY_GROUP: Record<string, IconKey> = {
  housing: "home",
  food: "utensils",
  transport: "car",
  health: "heart",
  lifestyle: "bag",
  entertainment: "ticket",
  income: "wallet",
  transfers: "swap",
  other: "other",
};

export const categoryIconKey = (name: string, group: string): IconKey => {
  const key = name.trim().toLowerCase();
  return BY_NAME[key] ?? byWord(key) ?? BY_GROUP[group.trim().toLowerCase()] ?? "tag";
};

const isIconKey = (key: string | undefined): key is IconKey =>
  (ICON_KEYS as readonly string[]).includes(key ?? "");

export const iconFor = (categories: Category[], name: string, group: string): IconKey => {
  const pinned = categories.find((c) => c.name === name && c.group === group)?.emoji;
  return isIconKey(pinned) ? pinned : categoryIconKey(name, group);
};
