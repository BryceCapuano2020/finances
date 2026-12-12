export type IconKey =
  | "home"
  | "building"
  | "utensils"
  | "bag"
  | "cart"
  | "zap"
  | "plug"
  | "car"
  | "bus"
  | "taxi"
  | "fuel"
  | "parking"
  | "coffee"
  | "droplet"
  | "wifi"
  | "phone"
  | "dumbbell"
  | "heart"
  | "shirt"
  | "laptop"
  | "ticket"
  | "plane"
  | "sparkles"
  | "paw"
  | "baby"
  | "charity"
  | "gift"
  | "receipt"
  | "cash"
  | "tax"
  | "shield"
  | "wallet"
  | "percent"
  | "plus"
  | "swap"
  | "card"
  | "bank"
  | "tv"
  | "school"
  | "hammer"
  | "shapes"
  | "other"
  | "help"
  | "tag";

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
};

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

export const categoryIconKey = (name: string, group: string): IconKey =>
  BY_NAME[name.trim().toLowerCase()] ?? BY_GROUP[group.trim().toLowerCase()] ?? "tag";
