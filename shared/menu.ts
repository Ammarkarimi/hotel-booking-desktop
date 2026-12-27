// The food menu: dishes and drinks with their prices. "Order food" adds what a guest ordered to the
// room's bill at the menu price. Pure: no database code.
import { round2 } from "./pricing";
import type { MenuItem } from "./types";

/** A starting menu for a small hotel; the owner changes the prices or deletes what they do not serve. */
export const SAMPLE_MENU: Array<{ name: string; category: string; price: number }> = [
  { name: "Tea", category: "Drinks", price: 20 },
  { name: "Coffee", category: "Drinks", price: 30 },
  { name: "Mineral water (1 litre)", category: "Drinks", price: 20 },
  { name: "Cold drink", category: "Drinks", price: 40 },
  { name: "Poha", category: "Breakfast", price: 60 },
  { name: "Aloo paratha with curd", category: "Breakfast", price: 90 },
  { name: "Bread omelette", category: "Breakfast", price: 70 },
  { name: "Veg thali", category: "Lunch & dinner", price: 180 },
  { name: "Dal rice", category: "Lunch & dinner", price: 140 },
  { name: "Paneer butter masala", category: "Lunch & dinner", price: 220 },
  { name: "Roti", category: "Lunch & dinner", price: 15 },
];

/** Sections in the order they were first used, each with its dishes in menu order. */
export function menuSections<T extends { category: string }>(items: T[]): Array<{ section: string; items: T[] }> {
  const sections = new Map<string, T[]>();
  for (const item of items) sections.set(item.category, [...(sections.get(item.category) ?? []), item]);
  return [...sections].map(([section, list]) => ({ section, items: list }));
}

/** What the guest ordered, one line per dish at the menu price. `missing`: a dish is no longer on the menu. */
export function orderLines(order: Array<{ menuItemId: string; quantity: number }>, menu: MenuItem[]) {
  const byId = new Map(menu.map((m) => [m.id, m]));
  const qty = new Map<string, number>();
  for (const o of order) qty.set(o.menuItemId, (qty.get(o.menuItemId) ?? 0) + o.quantity);
  let missing = false;
  const lines: Array<{ name: string; quantity: number; unitPrice: number; amount: number }> = [];
  for (const [id, quantity] of qty) {
    if (quantity <= 0) continue;
    const item = byId.get(id);
    if (!item?.active) missing = true;
    else lines.push({ name: item.name, quantity, unitPrice: item.price, amount: round2(quantity * item.price) });
  }
  return { lines, missing, total: round2(lines.reduce((s, l) => s + l.amount, 0)) };
}
