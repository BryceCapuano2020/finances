import type { Account, BudgetLine, Category, Goal, IsoMonth, Rule } from "@finances/core";
import { byIds, byKey, type ChangeLog } from "./changes/index.ts";
import {
  type AccountRow,
  type BudgetLineRow,
  type CategoryRow,
  flag,
  type GoalRow,
  type RuleRow,
  toAccount,
  toBudgetLine,
  toCategory,
  toGoal,
  toRule,
} from "./ledger-rows.ts";

export interface AccountPatch {
  userName?: string | null;
  hidden?: boolean;
}

export interface LedgerEdits {
  updateAccount(id: string, patch: AccountPatch): Promise<Account | null>;
  setBudgetLine(
    month: IsoMonth,
    categoryId: string,
    plannedCents: number,
  ): Promise<BudgetLine | null>;
  deleteBudgetLine(month: IsoMonth, categoryId: string): Promise<boolean>;
  createCategory(input: Omit<Category, "id">): Promise<Category>;
  updateCategory(id: string, patch: Partial<Omit<Category, "id">>): Promise<Category | null>;
  createGoal(input: Omit<Goal, "id">): Promise<Goal>;
  updateGoal(id: string, patch: Partial<Omit<Goal, "id">>): Promise<Goal | null>;
  deleteGoal(id: string): Promise<boolean>;
  createRule(input: Omit<Rule, "id">): Promise<Rule>;
  updateRule(id: string, patch: Partial<Omit<Rule, "id">>): Promise<Rule | null>;
  deleteRule(id: string): Promise<boolean>;
  reorderRules(ids: string[]): Promise<boolean>;
}

export const ledgerEdits = (db: D1Database, newId: () => string, log: ChangeLog): LedgerEdits => {
  const statement = (sql: string, ...params: unknown[]) => db.prepare(sql).bind(...params);
  const logged = async (table: string, key: unknown[], sql: string, ...params: unknown[]) => {
    const [result] = await log.write([byKey(table, ...key)], [statement(sql, ...params)]);
    return result as D1Result;
  };
  const first = <Row>(sql: string, ...params: unknown[]) =>
    db
      .prepare(sql)
      .bind(...params)
      .first<Row>();
  const removed = async (table: string, sql: string, id: string) =>
    (await logged(table, [id], sql, id)).meta.changes > 0;
  const manualId = () => `manual:${newId()}`;

  const categoryById = async (id: string) => {
    const row = await first<CategoryRow>("SELECT * FROM categories WHERE id = ?", id);
    return row && toCategory(row);
  };
  const goalById = async (id: string) => {
    const row = await first<GoalRow>("SELECT * FROM goals WHERE id = ?", id);
    return row && toGoal(row);
  };
  const ruleById = async (id: string) => {
    const row = await first<RuleRow>("SELECT * FROM rules WHERE id = ?", id);
    return row && toRule(row);
  };

  const insertRule = (id: string, rule: Omit<Rule, "id">) =>
    logged(
      "rules",
      [id],
      `INSERT INTO rules (id, source, criteria_json, actions_json, position)
       VALUES (?, 'manual', ?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM rules))`,
      id,
      JSON.stringify(rule.criteria),
      JSON.stringify(rule.actions),
    );

  return {
    async setBudgetLine(month, categoryId, plannedCents) {
      const r = await logged(
        "budget_lines",
        [month, categoryId],
        `INSERT INTO budget_lines (month, category_id, planned_cents, rollover_cents)
         SELECT ?, id, ?, 0 FROM categories WHERE id = ?
         ON CONFLICT(month, category_id) DO UPDATE SET planned_cents = excluded.planned_cents, source = NULL`,
        month,
        plannedCents,
        categoryId,
      );
      if (r.meta.changes === 0) return null;
      const row = await first<BudgetLineRow>(
        "SELECT * FROM budget_lines WHERE month = ? AND category_id = ?",
        month,
        categoryId,
      );
      return row && toBudgetLine(row);
    },

    async deleteBudgetLine(month, categoryId) {
      const r = await logged(
        "budget_lines",
        [month, categoryId],
        "DELETE FROM budget_lines WHERE month = ? AND category_id = ?",
        month,
        categoryId,
      );
      return r.meta.changes > 0;
    },

    async createCategory(input) {
      const category = { ...input, id: manualId() };
      await logged(
        "categories",
        [category.id],
        `INSERT INTO categories (id, name, grp, kind, variability, rollover, emoji, disabled)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        category.id,
        category.name,
        category.group,
        category.kind,
        category.variability,
        flag(category.rollover),
        category.emoji,
        flag(category.disabled),
      );
      return category;
    },

    async updateAccount(id, patch) {
      const row = await first<AccountRow>("SELECT * FROM accounts WHERE id = ?", id);
      if (!row) return null;
      const next = {
        ...row,
        user_name: patch.userName === undefined ? row.user_name : patch.userName?.trim() || null,
        hidden: patch.hidden === undefined ? row.hidden : flag(patch.hidden),
      };
      await logged(
        "accounts",
        [id],
        "UPDATE accounts SET user_name = ?, hidden = ? WHERE id = ?",
        next.user_name,
        next.hidden,
        id,
      );
      return toAccount(next);
    },

    async updateCategory(id, patch) {
      const current = await categoryById(id);
      if (!current) return null;
      const next = { ...current, ...patch };
      await logged(
        "categories",
        [id],
        `UPDATE categories SET name = ?, grp = ?, kind = ?, kind_from_user = kind_from_user OR ?, variability = ?, rollover = ?, emoji = ?, disabled = ?
         WHERE id = ?`,
        next.name,
        next.group,
        next.kind,
        flag(next.kind !== current.kind),
        next.variability,
        flag(next.rollover),
        next.emoji,
        flag(next.disabled),
        id,
      );
      return next;
    },

    async createGoal(input) {
      const goal = { ...input, id: manualId() };
      await logged(
        "goals",
        [goal.id],
        `INSERT INTO goals (id, source, name, target_cents, current_cents, monthly_planned_cents, account_ids_json, target_month)
         VALUES (?, 'manual', ?, ?, ?, ?, ?, ?)`,
        goal.id,
        goal.name,
        goal.targetCents,
        goal.currentCents,
        goal.monthlyPlannedCents,
        JSON.stringify(goal.accountIds ?? []),
        goal.targetMonth ?? "",
      );
      return goal;
    },

    async updateGoal(id, patch) {
      const current = await goalById(id);
      if (!current) return null;
      const next = { ...current, ...patch };
      await logged(
        "goals",
        [id],
        "UPDATE goals SET name = ?, target_cents = ?, current_cents = ?, monthly_planned_cents = ?, account_ids_json = ?, target_month = ? WHERE id = ?",
        next.name,
        next.targetCents,
        next.currentCents,
        next.monthlyPlannedCents,
        JSON.stringify(next.accountIds ?? []),
        next.targetMonth ?? "",
        id,
      );
      return goalById(id);
    },

    deleteGoal: (id) => removed("goals", "DELETE FROM goals WHERE id = ?", id),

    async createRule(input) {
      const rule = { ...input, id: manualId() };
      await insertRule(rule.id, input);
      return rule;
    },

    async updateRule(id, patch) {
      const current = await ruleById(id);
      if (!current) return null;
      const next = { ...current, ...patch };
      await logged(
        "rules",
        [id],
        "UPDATE rules SET criteria_json = ?, actions_json = ? WHERE id = ?",
        JSON.stringify(next.criteria),
        JSON.stringify(next.actions),
        id,
      );
      return next;
    },

    deleteRule: (id) => removed("rules", "DELETE FROM rules WHERE id = ?", id),

    async reorderRules(ids) {
      const existing = (await db.prepare("SELECT id FROM rules").all<{ id: string }>()).results;
      const sameSet =
        new Set(ids).size === ids.length &&
        ids.length === existing.length &&
        existing.every((r) => ids.includes(r.id));
      if (!sameSet) return false;
      await log.write(
        [byIds("rules", ids)],
        ids.map((id, position) =>
          statement("UPDATE rules SET position = ? WHERE id = ?", position, id),
        ),
      );
      return true;
    },
  };
};
