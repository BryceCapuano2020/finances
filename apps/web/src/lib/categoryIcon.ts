export type IconKey =
  | "home"
  | "utensils"
  | "bag"
  | "cart"
  | "zap"
  | "car"
  | "coffee"
  | "heart"
  | "plane"
  | "film"
  | "dumbbell"
  | "briefcase"
  | "other"
  | "tag";

const RULES: [IconKey, RegExp][] = [
  ["cart", /grocer|supermarket/],
  ["coffee", /coffee|cafe/],
  ["utensils", /restaurant|dining|food|takeout|bar\b/],
  ["bag", /shop|clothing|retail|store/],
  ["zap", /electric|utilit|internet|phone|gas\b|water|power/],
  ["home", /rent|mortgage|housing|home|insurance/],
  ["car", /transit|transport|auto|car\b|fuel|parking|taxi|ride/],
  ["heart", /health|medical|pharmacy|doctor/],
  ["plane", /travel|flight|hotel|vacation/],
  ["film", /entertain|streaming|movie|music|subscription/],
  ["dumbbell", /gym|fitness|sport/],
  ["briefcase", /income|pay|salary|work/],
  ["other", /^other$/],
];

export const categoryIconKey = (name: string, group: string): IconKey => {
  const byName = name.toLowerCase();
  const byGroup = group.toLowerCase();
  for (const [key, pattern] of RULES) if (pattern.test(byName)) return key;
  for (const [key, pattern] of RULES) if (pattern.test(byGroup)) return key;
  return "tag";
};
