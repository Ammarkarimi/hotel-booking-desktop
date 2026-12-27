// The hotel's costs: what kinds there are, and who may add or change one. Pure.
import { addDays } from "./dates";

export const EXPENSE_CATEGORIES = ["salaries", "utilities", "supplies", "kitchen", "laundry", "repairs", "rent", "internet_phone", "commission", "marketing", "taxes_fees", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const EXPENSE_LABELS: Record<ExpenseCategory, string> = {
  salaries: "Salaries",
  utilities: "Electricity & water",
  supplies: "Room supplies",
  kitchen: "Kitchen & groceries",
  laundry: "Laundry",
  repairs: "Repairs",
  rent: "Rent",
  internet_phone: "Internet & phone",
  commission: "Commission",
  marketing: "Advertising",
  taxes_fees: "Taxes & fees",
  other: "Other",
};
export const expenseLabel = (c: string) => EXPENSE_LABELS[c as ExpenseCategory] ?? c;
export const EXPENSE_METHODS = ["cash", "upi", "card", "bank_transfer", "other"];

/** Front-desk staff may write down costs from the last week; the owner and manager any past date. */
export function expenseDateProblem(date: string, today: string, admin: boolean): string | null {
  if (date > today) return "The date cannot be in the future";
  if (!admin && date < addDays(today, -7)) return "Front desk can add costs from the last 7 days only. Ask the owner for older ones.";
  return null;
}

/** The owner and manager change any cost; staff only their own, on the day they wrote it. */
export function canChangeExpense(e: { addedById: string | null; createdAt: string }, staffId: string, today: string, admin: boolean) {
  return admin || (e.addedById === staffId && e.createdAt.slice(0, 10) === today);
}
