// The hotel's costs: salaries, electricity, supplies and so on. Front-desk staff write down what
// they pay out and see only their own entries; the owner and manager see everything.
import { isDateKey, todayKey } from "../../shared/dates";
import { EXPENSE_CATEGORIES, EXPENSE_METHODS, canChangeExpense, expenseDateProblem, expenseLabel } from "../../shared/expenses";
import { can, money } from "../../shared/format";
import { round2 } from "../../shared/pricing";
import type { Expense } from "../../shared/types";
import { all, get, insert, now, run, update } from "../db";
import { fail, log, numberIn, opt, requirePerm, str } from "./context";

export const expensesApi = {
  "expenses.list": ({ from, to }: { from: string; to: string }): Expense[] => {
    const staff = requirePerm("frontdesk");
    if (!isDateKey(from) || !isDateKey(to)) fail("Please choose the dates");
    const admin = can(staff.role, "reports");
    const today = todayKey();
    return all<Expense>("SELECT * FROM expenses WHERE date >= ? AND date <= ? AND (? OR addedById = ?) ORDER BY date DESC, createdAt DESC", from, to, admin, staff.id).map((e) => ({ ...e, canEdit: canChangeExpense(e, staff.id, today, admin) }));
  },
  "expenses.save": (input: { id?: string; date: string; category: string; title: string; description?: string; amount: number; method: string }) => {
    const staff = requirePerm("frontdesk");
    const admin = can(staff.role, "reports");
    const today = todayKey();
    if (!isDateKey(input.date)) fail("Please choose the date");
    const problem = expenseDateProblem(input.date, today, admin);
    if (problem) fail(problem);
    if (!(EXPENSE_CATEGORIES as readonly string[]).includes(input.category)) fail("Please choose what kind of cost this is");
    const title = str(input.title, 120);
    if (!title) fail("Please write what the money was spent on");
    if (!EXPENSE_METHODS.includes(input.method)) fail("Please choose how it was paid");
    const values = { date: input.date, category: input.category, title, description: opt(input.description, 1000), amount: round2(numberIn(input.amount, "Amount", 0.01, 1e8)), method: input.method };
    if (input.id) {
      const old = get<Expense>("SELECT * FROM expenses WHERE id = ?", input.id);
      if (!old) fail("This cost was not found");
      if (!canChangeExpense(old, staff.id, today, admin)) fail("You can change only your own costs, on the day you wrote them. Please ask the owner.");
      update("expenses", old.id, values);
      log("Changed a cost", `${old.title} ${money(old.amount)} → ${title} ${money(values.amount)}`);
      return old.id;
    }
    log("Added a cost", `${expenseLabel(values.category)}: ${title} ${money(values.amount)}`);
    return insert("expenses", { ...values, addedBy: staff.name, addedById: staff.id, createdAt: now() });
  },
  "expenses.delete": ({ id }: { id: string }) => {
    const staff = requirePerm("frontdesk");
    const old = get<Expense>("SELECT * FROM expenses WHERE id = ?", id);
    if (!old) fail("This cost was not found");
    if (!canChangeExpense(old, staff.id, todayKey(), can(staff.role, "reports"))) fail("You can delete only your own costs, on the day you wrote them. Please ask the owner.");
    run("DELETE FROM expenses WHERE id = ?", id);
    log("Deleted a cost", `${old.title} ${money(old.amount)}`);
    return true;
  },
};
