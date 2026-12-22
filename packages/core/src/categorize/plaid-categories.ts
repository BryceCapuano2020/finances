export const DEFAULT_CATEGORY_NAMES = [
  "Groceries",
  "Restaurants",
  "Coffee Shops",
  "Gas",
  "Public Transit",
  "Taxi & Ride Shares",
  "Parking & Tolls",
  "Rent",
  "Mortgage",
  "Gas & Electric",
  "Water",
  "Internet & Cable",
  "Phone",
  "Gym",
  "Medical",
  "Shopping",
  "Clothing",
  "Electronics",
  "Entertainment & Recreation",
  "Travel & Vacation",
  "Personal",
  "Pets",
  "Child Care",
  "Charity",
  "Gifts",
  "Financial Fees",
  "Cash & ATM",
  "Taxes",
  "Insurance",
  "Paychecks",
  "Interest",
  "Other Income",
  "Transfer",
  "Credit Card Payment",
  "Loan Repayment",
  "Uncategorized",
];

const DETAILED: Record<string, string> = {
  FOOD_AND_DRINK_GROCERIES: "Groceries",
  FOOD_AND_DRINK_COFFEE: "Coffee Shops",
  FOOD_AND_DRINK_RESTAURANT: "Restaurants",
  FOOD_AND_DRINK_FAST_FOOD: "Restaurants",
  TRANSPORTATION_GAS: "Gas",
  TRANSPORTATION_PUBLIC_TRANSIT: "Public Transit",
  TRANSPORTATION_TAXIS_AND_RIDE_SHARES: "Taxi & Ride Shares",
  TRANSPORTATION_PARKING: "Parking & Tolls",
  TRANSPORTATION_TOLLS: "Parking & Tolls",
  TRAVEL_RENTAL_CARS: "Taxi & Ride Shares",
  RENT_AND_UTILITIES_RENT: "Rent",
  RENT_AND_UTILITIES_GAS_AND_ELECTRICITY: "Gas & Electric",
  RENT_AND_UTILITIES_WATER: "Water",
  RENT_AND_UTILITIES_INTERNET_AND_CABLE: "Internet & Cable",
  RENT_AND_UTILITIES_TELEPHONE: "Phone",
  PERSONAL_CARE_GYMS_AND_FITNESS_CENTERS: "Gym",
  GENERAL_MERCHANDISE_CLOTHING_AND_ACCESSORIES: "Clothing",
  GENERAL_MERCHANDISE_ELECTRONICS: "Electronics",
  GENERAL_MERCHANDISE_PET_SUPPLIES: "Pets",
  GENERAL_MERCHANDISE_GIFTS_AND_NOVELTIES: "Gifts",
  MEDICAL_VETERINARY_SERVICES: "Pets",
  GENERAL_SERVICES_CHILDCARE: "Child Care",
  GENERAL_SERVICES_INSURANCE: "Insurance",
  GOVERNMENT_AND_NON_PROFIT_DONATIONS: "Charity",
  GOVERNMENT_AND_NON_PROFIT_TAX_PAYMENT: "Taxes",
  TRANSFER_OUT_WITHDRAWAL: "Cash & ATM",
  INCOME_WAGES: "Paychecks",
  INCOME_INTEREST_EARNED: "Interest",
  LOAN_PAYMENTS_CREDIT_CARD_PAYMENT: "Credit Card Payment",
  LOAN_PAYMENTS_MORTGAGE_PAYMENT: "Mortgage",
};

const PRIMARY: Record<string, string> = {
  INCOME: "Other Income",
  TRANSFER_IN: "Transfer",
  TRANSFER_OUT: "Transfer",
  LOAN_PAYMENTS: "Loan Repayment",
  BANK_FEES: "Financial Fees",
  ENTERTAINMENT: "Entertainment & Recreation",
  FOOD_AND_DRINK: "Restaurants",
  GENERAL_MERCHANDISE: "Shopping",
  HOME_IMPROVEMENT: "Shopping",
  MEDICAL: "Medical",
  PERSONAL_CARE: "Personal",
  TRAVEL: "Travel & Vacation",
};

const primaryOf = (code: string): string | undefined =>
  Object.keys(PRIMARY)
    .filter((primary) => code.startsWith(`${primary}_`))
    .sort((a, b) => b.length - a.length)[0];

export const defaultCategoryName = (code: string): string | undefined => {
  const primary = primaryOf(code);
  return DETAILED[code] ?? (primary ? PRIMARY[primary] : undefined);
};

// Imported categories keep Monarch's names. These are the ones that differ from ours.
const MONARCH: Record<string, string> = {
  Restaurants: "Restaurants & Bars",
  Gym: "Fitness",
};

/** The names a default can go by, ours first. */
export const namesOfDefault = (name: string): string[] => {
  const monarch = MONARCH[name];
  return monarch ? [name, monarch] : [name];
};
