// Correcting a bill after check-out. The GST invoice itself never changes: a lower amount makes a
// credit note and a higher amount (or a forgotten item) makes a debit note, each with its own
// number, against the invoice. GST is at the rate on the invoice. Pure: no database code.
import { round2 } from "./pricing";
import { sacFor } from "./format";
import type { Bill, BillNote, Charge, NoteLine } from "./types";

/** One line of the bill as it stands now, after any earlier corrections. */
export interface BillLine {
  ref: string; // "room", the id of the extra, or the id of an item added by a debit note
  category: string; // "room" or the extra's category
  description: string;
  date: string;
  amount: number; // before GST
}

export function currentLines(bill: Bill, charges: Charge[], notes: BillNote[]): BillLine[] {
  const lines = new Map<string, BillLine>();
  lines.set("room", { ref: "room", category: "room", description: "Room charges", date: bill.invoiceDate, amount: bill.roomTaxable });
  for (const c of charges) lines.set(c.id, { ref: c.id, category: c.category, description: c.description, date: c.date, amount: c.amount });
  for (const n of notes) {
    for (const l of n.lines) {
      const line = lines.get(l.ref) ?? { ref: l.ref, category: l.category, description: l.description, date: l.date, amount: 0 };
      lines.set(l.ref, { ...line, amount: round2(line.amount + (n.kind === "credit" ? -l.taxable : l.taxable)) });
    }
  }
  return [...lines.values()];
}

export interface NoteDraft {
  kind: "credit" | "debit";
  lines: NoteLine[];
  roomTaxable: number;
  roomTax: number;
  extras: number;
  extrasTax: number;
  totalAmount: number;
}

/** The notes needed to take the bill from `lines` to the new amounts: none, a credit note, a debit note, or one of each. */
export function correctionNotes(bill: Bill, lines: BillLine[], notes: BillNote[], next: Map<string, number>, added: BillLine[]): NoteDraft[] {
  const out: NoteDraft[] = [];
  const all = [...lines.map((l) => ({ line: l, delta: round2((next.get(l.ref) ?? l.amount) - l.amount) })), ...added.map((l) => ({ line: l, delta: round2(l.amount) }))];
  const sign = (n: BillNote) => (n.kind === "credit" ? -1 : 1);
  for (const kind of ["credit", "debit"] as const) {
    const mine = all.filter((x) => (kind === "credit" ? x.delta < 0 : x.delta > 0)).map((x) => ({ ...x, taxable: Math.abs(x.delta) }));
    if (!mine.length) continue;
    const tax = (room: boolean) => {
      const part = mine.filter((x) => (x.line.ref === "room") === room);
      const taxable = round2(part.reduce((s, x) => s + x.taxable, 0));
      const rate = room ? bill.roomTaxRate : bill.extrasTaxRate;
      const billed = room ? bill.roomTaxable : bill.extras;
      const billedTax = room ? bill.roomTax : bill.extrasTax;
      const left = round2(billed + notes.reduce((s, n) => s + sign(n) * (room ? n.roomTaxable : n.extras), 0));
      const taxLeft = round2(billedTax + notes.reduce((s, n) => s + sign(n) * (room ? n.roomTax : n.extrasTax), 0));
      // Taking everything off takes off exactly the GST that is left, to the paisa.
      if (kind === "credit" && taxable && taxable === left) return { taxable, tax: taxLeft };
      const t = round2((taxable * rate) / 100);
      return { taxable, tax: kind === "credit" ? Math.min(t, taxLeft) : t };
    };
    const room = tax(true);
    const extras = tax(false);
    out.push({
      kind,
      lines: mine.map((x) => ({ ref: x.line.ref, category: x.line.category, description: x.line.description, date: x.line.date, sac: x.line.ref === "room" ? "996311" : sacFor(x.line.category), taxable: x.taxable, rate: x.line.ref === "room" ? bill.roomTaxRate : bill.extrasTaxRate })),
      roomTaxable: room.taxable,
      roomTax: room.tax,
      extras: extras.taxable,
      extrasTax: extras.tax,
      totalAmount: round2(room.taxable + room.tax + extras.taxable + extras.tax),
    });
  }
  return out;
}

/** How much the notes change the bill total: negative when money was taken off. */
export function noteAdjustment(notes: Array<{ kind: string; totalAmount: number }>) {
  return round2(notes.reduce((s, n) => s + (n.kind === "credit" ? -n.totalAmount : n.totalAmount), 0));
}
