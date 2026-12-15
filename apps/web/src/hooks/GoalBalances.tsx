import { createContext, type ReactNode, useContext } from "react";
import { type AccountHistory, useAccountHistory } from "./useAccountHistory.ts";

const YEAR_DAYS = 365;

const BalancesContext = createContext<AccountHistory | null>(null);

const Provider = ({ children }: { children: ReactNode }) => (
  <BalancesContext value={useAccountHistory(YEAR_DAYS)}>{children}</BalancesContext>
);

export const GoalBalances = ({ children }: { children: ReactNode }) =>
  useContext(BalancesContext) ? children : <Provider>{children}</Provider>;

export const useGoalBalances = (): AccountHistory => {
  const balances = useContext(BalancesContext);
  if (!balances) throw new Error("useGoalBalances needs a GoalBalances parent");
  return balances;
};
