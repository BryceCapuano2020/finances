import { createContext, type ReactNode, useContext } from "react";
import { type AccountHistory, useAccountHistory } from "./useAccountHistory.ts";

const YEAR_DAYS = 365;

const BalancesContext = createContext<AccountHistory | null>(null);

interface Props {
  children: ReactNode;
  background?: boolean | undefined;
}

const Provider = ({ children, background }: Props) => (
  <BalancesContext value={useAccountHistory(YEAR_DAYS, background)}>{children}</BalancesContext>
);

export const GoalBalances = ({ children, background }: Props) =>
  useContext(BalancesContext) ? children : <Provider background={background}>{children}</Provider>;

export const useGoalBalances = (): AccountHistory => {
  const balances = useContext(BalancesContext);
  if (!balances) throw new Error("useGoalBalances needs a GoalBalances parent");
  return balances;
};
