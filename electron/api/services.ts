// Room services put on the guest's bill: the food menu and food orders, and laundry given and returned.
import { SAMPLE_MENU, orderLines } from "../../shared/menu";
import type { MenuItem } from "../../shared/types";
import { all, get, insert, now, run, scalar, tx, update } from "../db";
import { bool, fail, log, numberIn, requirePerm, requireStaff, str } from "./context";
import { addCharge, loadBooking } from "./bookings";

function menu(): MenuItem[] {
  return all("SELECT id, name, category, price, active FROM menu_items ORDER BY sortOrder, rowid").map((m) => ({ ...m, active: !!m.active }) as unknown as MenuItem);
}

export function addSampleMenu() {
  SAMPLE_MENU.forEach((m, i) => insert("menu_items", { ...m, active: 1, sortOrder: i }));
}

export const servicesApi = {
  /** Guests staying now, for choosing whose bill an order goes on. */
  "services.staying": () => {
    requirePerm("frontdesk");
    return all(
      `SELECT b.id, b.number, r.roomNumber, trim(g.firstName || ' ' || g.lastName) AS guestName FROM bookings b
       JOIN rooms r ON r.id = b.roomId JOIN guests g ON g.id = b.guestId WHERE b.status = 'checked_in' ORDER BY r.sortOrder, r.roomNumber`
    );
  },

  // Food menu -----------------------------------------------------------------------------------
  "menu.list": () => (requireStaff(), menu()),
  "menu.save": (input: { id?: string; name: string; category?: string; price: number; active?: boolean }) => {
    requirePerm("settings");
    const name = str(input.name, 80);
    if (!name) fail("Please enter the name of the dish");
    const values = { name, category: str(input.category, 40) || "Food", price: numberIn(input.price, "Price", 0.01, 100000), active: input.active === undefined ? 1 : bool(input.active) ? 1 : 0 };
    if (input.id) update("menu_items", input.id, values);
    else insert("menu_items", { ...values, sortOrder: (scalar<number | null>("SELECT MAX(sortOrder) FROM menu_items") ?? 0) + 1 });
    log("Changed the food menu", `${name} ₹${values.price}${values.active ? "" : " (not served now)"}`);
    return menu();
  },
  "menu.delete": ({ id }: { id: string }) => {
    requirePerm("settings");
    const m = get<{ name: string }>("SELECT name FROM menu_items WHERE id = ?", id);
    run("DELETE FROM menu_items WHERE id = ?", id);
    if (m) log("Changed the food menu", `Removed ${m.name}`);
    return menu();
  },
  "menu.addSample": () => {
    requirePerm("settings");
    if (menu().length) fail("The menu already has dishes");
    tx(addSampleMenu);
    return menu();
  },
  "orders.add": (input: { bookingId: string; items: Array<{ menuItemId: string; quantity: number }> }) => {
    requirePerm("frontdesk");
    const items = (Array.isArray(input.items) ? input.items : []).map((i) => ({ menuItemId: str(i.menuItemId), quantity: Math.round(numberIn(i.quantity, "Quantity", 0, 500)) }));
    const { lines, missing } = orderLines(items, menu());
    if (missing) fail("A dish in this order is no longer on the menu. Please choose again.");
    if (!lines.length) fail("Please choose at least one dish");
    return tx(() => {
      const b = loadBooking(input.bookingId);
      for (const l of lines) addCharge(b, { category: "food", description: l.name, quantity: l.quantity, unitPrice: l.unitPrice });
      return loadBooking(b.id);
    });
  },

  // Laundry -------------------------------------------------------------------------------------
  "laundry.list": () => {
    requirePerm("frontdesk");
    const rows = all(
      `SELECT c.id, c.bookingId, c.description, c.quantity, c.unitPrice, c.amount, c.date, c.addedBy, c.returnedAt, c.returnedBy, b.number, b.status, r.roomNumber,
         trim(g.firstName || ' ' || g.lastName) AS guestName, g.phone
       FROM charges c JOIN bookings b ON b.id = c.bookingId JOIN rooms r ON r.id = b.roomId JOIN guests g ON g.id = b.guestId
       WHERE c.category = 'laundry' AND b.status NOT IN ('cancelled', 'no_show')
       ORDER BY c.returnedAt IS NOT NULL, c.returnedAt DESC, c.date, c.rowid LIMIT 300`
    );
    // The price per piece used last time, so it is not typed again and again.
    return { rows, lastRate: scalar<number | null>("SELECT unitPrice FROM charges WHERE category = 'laundry' ORDER BY rowid DESC LIMIT 1") };
  },
  "laundry.add": (input: { bookingId: string; pieces: number; rate: number; note?: string }) => {
    requirePerm("frontdesk");
    const pieces = numberIn(input.pieces, "Number of clothes", 1, 500);
    if (!Number.isInteger(pieces)) fail("Please enter a whole number of clothes");
    const rate = numberIn(input.rate, "Price per piece", 0, 10000);
    const note = str(input.note, 100);
    return tx(() => {
      const b = loadBooking(input.bookingId);
      addCharge(b, { category: "laundry", description: note ? `Laundry: ${note}` : "Laundry", quantity: pieces, unitPrice: rate });
      return loadBooking(b.id);
    });
  },
  /** Works after check-out too: clothes are sometimes sent on later. */
  "laundry.returned": ({ id, returned }: { id: string; returned: boolean }) => {
    const staff = requirePerm("frontdesk");
    const c = get<{ id: string; bookingId: string; description: string; quantity: number }>("SELECT * FROM charges WHERE id = ? AND category = 'laundry'", id);
    if (!c) fail("Laundry not found");
    update("charges", c.id, { returnedAt: returned ? now() : null, returnedBy: returned ? staff.name : null });
    log(returned ? "Laundry returned" : "Laundry not returned yet", `${c.description} (${c.quantity})`, c.bookingId);
    return loadBooking(c.bookingId);
  },
};
