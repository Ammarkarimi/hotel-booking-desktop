import { test } from "node:test";
import assert from "node:assert/strict";
import { correctionNotes, currentLines, noteAdjustment, type NoteDraft } from "../shared/corrections";
import { splitAcross, summarizeGroup } from "../shared/groups";
import { orderLines } from "../shared/menu";
import { canChangeExpense, expenseDateProblem } from "../shared/expenses";
import { moneyLedger, parseTallyLedgers, salesEntries, tallyMastersXml, tallyVouchersXml, type TallyInvoice } from "../shared/tally";
import type { Bill, BillNote, Charge, GroupRoom } from "../shared/types";

const bill = { id: "b", bookingId: "k", invoiceNumber: "INV/2026-27/0001", invoiceDate: "2026-12-10", nights: 2, roomCharges: 4000, discount: 0, roomTaxable: 4000, roomTaxRate: 5, roomTax: 200, extras: 333.33, extrasTaxRate: 5, extrasTax: 16.67, totalAmount: 4550, generatedAt: "" } as Bill;
const charges = [
  { id: "c1", category: "food", description: "Dinner", amount: 233.33, date: "2026-12-09" },
  { id: "c2", category: "laundry", description: "Laundry", amount: 100, date: "2026-12-09" },
] as Charge[];
const issued = (d: NoteDraft, n: number) => ({ ...d, id: `n${n}`, bookingId: "k", noteNumber: `CN/${n}`, noteDate: "2026-12-11", reason: "x", roomTaxRate: 5, extrasTaxRate: 5, createdBy: "", createdAt: "" }) as BillNote;

test("a lower amount makes a credit note at the invoice's GST rate", () => {
  const lines = currentLines(bill, charges, []);
  const [note, ...rest] = correctionNotes(bill, lines, [], new Map([["room", 3500]]), []);
  assert.equal(rest.length, 0);
  assert.deepEqual([note.kind, note.roomTaxable, note.roomTax, note.extras, note.totalAmount], ["credit", 500, 25, 0, 525]);
  assert.equal(note.lines[0].sac, "996311");
});

test("less on one line and more on another makes a credit note and a debit note", () => {
  const lines = currentLines(bill, charges, []);
  const notes = correctionNotes(bill, lines, [], new Map([["c2", 0]]), [{ ref: "new", category: "food", description: "Breakfast", date: "2026-12-10", amount: 200 }]);
  assert.deepEqual(notes.map((n) => [n.kind, n.extras, n.extrasTax, n.totalAmount]), [["credit", 100, 5, 105], ["debit", 200, 10, 210]]);
  assert.equal(noteAdjustment(notes), 105);
});

test("corrections add up: taking everything off in steps leaves exactly zero", () => {
  const notes: BillNote[] = [];
  for (const amount of [111.11, 0]) {
    const lines = currentLines(bill, charges, notes);
    const next = new Map(lines.map((l) => [l.ref, l.ref === "c2" ? 0 : Math.min(amount, l.amount)]));
    for (const d of correctionNotes(bill, lines, notes, next, [])) notes.push(issued(d, notes.length + 1));
  }
  assert.equal(noteAdjustment(notes), -bill.totalAmount);
  assert.ok(currentLines(bill, charges, notes).every((l) => l.amount === 0));
  assert.equal(correctionNotes(bill, currentLines(bill, charges, notes), notes, new Map(), []).length, 0);
});

test("an item added by a debit note can be taken off again", () => {
  const added = { ref: "x1", category: "food", description: "Tea", date: "2026-12-10", amount: 40 };
  const first = correctionNotes(bill, currentLines(bill, charges, []), [], new Map(), [added]).map((d) => issued(d, 1));
  const lines = currentLines(bill, charges, first);
  assert.equal(lines.find((l) => l.ref === "x1")!.amount, 40);
  const [credit] = correctionNotes(bill, lines, first, new Map([["x1", 0]]), []);
  assert.equal(noteAdjustment([...first, credit]), 0);
});

test("a group payment pays rooms in order and always adds up", () => {
  const rooms = [{ id: "a", balance: 1000 }, { id: "b", balance: 500.5 }, { id: "c", balance: 700, status: "cancelled" }];
  assert.deepEqual(splitAcross(1200, rooms), [{ id: "a", amount: 1000 }, { id: "b", amount: 200 }]);
  assert.deepEqual(splitAcross(2000, rooms), [{ id: "a", amount: 1499.5 }, { id: "b", amount: 500.5 }]);
  assert.deepEqual(splitAcross(100, [rooms[2]]), []);
});

test("group totals leave out cancelled rooms but keep their money", () => {
  const r = (id: string, number: number, status: string, total: number, paid: number) => ({ id, number, status, total, paid, balance: total - paid, adults: 2, children: 0 }) as GroupRoom;
  const g = summarizeGroup("g", "Shah wedding", [r("b", 2, "reserved", 2000, 0), r("a", 1, "checked_in", 1000, 1500), r("c", 3, "cancelled", 900, 100)]);
  assert.deepEqual([g.total, g.paid, g.balance, g.adults, g.rooms[0].id], [3000, 1600, 1400, 4, "a"]);
});

test("food orders use the menu price and refuse dishes taken off the menu", () => {
  const menu = [{ id: "1", name: "Tea", category: "Drinks", price: 20, active: true }, { id: "2", name: "Poha", category: "Breakfast", price: 60, active: false }];
  assert.deepEqual(orderLines([{ menuItemId: "1", quantity: 2 }, { menuItemId: "1", quantity: 1 }], menu), { lines: [{ name: "Tea", quantity: 3, unitPrice: 20, amount: 60 }], missing: false, total: 60 });
  assert.equal(orderLines([{ menuItemId: "2", quantity: 1 }], menu).missing, true);
});

test("who may add and change costs", () => {
  assert.ok(expenseDateProblem("2026-12-28", "2026-12-27", true));
  assert.ok(expenseDateProblem("2026-12-19", "2026-12-27", false));
  assert.equal(expenseDateProblem("2026-12-20", "2026-12-27", false), null);
  assert.equal(expenseDateProblem("2025-01-01", "2026-12-27", true), null);
  const e = { addedById: "s1", createdAt: "2026-12-27T10:00:00.000+05:30" };
  assert.deepEqual([canChangeExpense(e, "s1", "2026-12-27", false), canChangeExpense(e, "s1", "2026-12-28", false), canChangeExpense(e, "s2", "2026-12-27", false), canChangeExpense(e, "s2", "2026-12-28", true)], [true, false, false, true]);
});

test("Tally vouchers balance and match the printed CGST and SGST", () => {
  const ledgers = parseTallyLedgers({ cash: "Cash in Hand", expenses: { rent: "Building Rent" } });
  assert.equal(ledgers.bank, "Bank Account");
  assert.equal(moneyLedger("ota_prepaid", ledgers), "Booking Sites");
  const inv: TallyInvoice = { id: "1", invoiceNumber: "INV/2026-27/0001", date: "2026-12-10", bookingNumber: 1001, guestName: "A & B", company: "Tata <Ltd>", gstin: "27AAACT1234K1Z5", state: "Maharashtra", room: "101", roomTaxable: 1714.29, extrasTaxable: 101, roomTax: 85.71, extrasTax: 5.05 };
  const entries = salesEntries(inv, ledgers);
  assert.ok(Math.abs(entries.reduce((s, e) => s + e.amount, 0)) < 0.001);
  assert.equal(entries.find((e) => e.ledger === "Output CGST")!.amount, -(42.86 + 2.53));
  const data = {
    company: "Hotel",
    ledgers,
    invoices: [inv],
    notes: [{ ...inv, id: "2", kind: "credit" as const, invoiceNumber: "CN/2026-27/0001", againstInvoice: inv.invoiceNumber, reason: "Wrong price", roomTaxable: 100, roomTax: 5, extrasTaxable: 0, extrasTax: 0 }],
    payments: [1, 2].map((seq) => ({ id: `p${seq}`, seq, date: "2026-12-10", bookingNumber: 1001, guestName: "A & B", amount: 500, method: "cash", type: seq === 1 ? "advance" : "refund" })),
    expenses: [{ id: "e", date: "2026-12-10", category: "rent", title: "December", amount: 9000, method: "cash" }],
  };
  const xml = tallyVouchersXml(data);
  for (const part of ['VCHTYPE="Sales"', 'VCHTYPE="Credit Note"', "P-1001-1", "R-1001-2", "Building Rent", "Tata &lt;Ltd&gt; (27AAACT1234K1Z5)", "Against invoice INV/2026-27/0001"]) assert.ok(xml.includes(part), part);
  for (const v of xml.split("</VOUCHER>").slice(0, -1)) {
    const sum = [...v.matchAll(/<AMOUNT>(-?[\d.]+)<\/AMOUNT>/g)].reduce((s, m) => s + Number(m[1]), 0);
    assert.ok(Math.abs(sum) < 0.001, `voucher does not balance: ${sum}`);
  }
  assert.ok(tallyMastersXml(data).includes("<PARTYGSTIN>27AAACT1234K1Z5</PARTYGSTIN>"));
});
