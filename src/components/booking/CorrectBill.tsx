// Correcting a bill after check-out: type what each line should have been, and a GST credit note
// (less) or debit note (more) is made. The invoice itself is never changed.
import { useEffect, useMemo, useState } from "react";
import { Plus, Printer, Trash2 } from "lucide-react";
import { api, bridge, errorText } from "../../api";
import { useApp } from "../../state";
import { Badge, Button, ErrorNote, Field, Input, Modal, Note, Row, Select } from "../ui";
import { correctionNotes, currentLines, noteAdjustment } from "../../../shared/corrections";
import { formatDate } from "../../../shared/dates";
import { CHARGE_CATEGORIES, label, money2 } from "../../../shared/format";
import type { FullBooking } from "../../../shared/types";

interface Added {
  key: number;
  category: string;
  description: string;
  amount: string;
}

export function CorrectBillDialog({ open, onClose, booking, onDone }: { open: boolean; onClose: () => void; booking: FullBooking; onDone: (b: FullBooking) => void }) {
  const { settings, toast } = useApp();
  const cur = settings?.currency;
  const bill = booking.bill;
  const lines = useMemo(() => (bill ? currentLines(bill, booking.charges, booking.notesIssued) : []), [bill, booking]);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [added, setAdded] = useState<Added[]>([]);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setAmounts(Object.fromEntries(lines.map((l) => [l.ref, String(l.amount)])));
    setAdded([]);
    setReason("");
    setError("");
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!bill) return null;
  const next = new Map(lines.map((l) => [l.ref, Math.max(0, Number(amounts[l.ref] ?? l.amount) || 0)]));
  const drafts = correctionNotes(
    bill,
    lines,
    booking.notesIssued,
    next,
    added.filter((a) => Number(a.amount) > 0).map((a) => ({ ref: `new${a.key}`, category: a.category, description: a.description || label(a.category), date: bill.invoiceDate, amount: Number(a.amount) }))
  );
  const change = noteAdjustment(drafts);
  const balance = booking.folio.balance + change;
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const b = await api<FullBooking>("bills.correct", {
        bookingId: booking.id,
        amounts: Object.fromEntries(next),
        added: added.filter((a) => Number(a.amount) > 0).map(({ category, description, amount }) => ({ category, description, amount: Number(amount) })),
        reason,
      });
      onDone(b);
      toast(drafts.length > 1 ? "Credit note and debit note made" : drafts[0].kind === "credit" ? "Credit note made" : "Debit note made");
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      width={640}
      title="Correct the bill"
      subtitle={`Invoice ${bill.invoiceNumber} · ${booking.guestName}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!drafts.length || !reason.trim()} onClick={save}>
            {drafts.length > 1 ? "Make both notes" : drafts[0]?.kind === "debit" ? "Make debit note" : "Make credit note"}
          </Button>
        </>
      }
    >
      <Note tone="blue" className="mb-3">
        Type what each amount should have been, <b>before GST</b>. The invoice stays in your records, as GST rules ask. A <b>credit note</b> takes the extra money off; a <b>debit note</b> adds what was missed.
      </Note>
      <table className="tbl">
        <thead>
          <tr>
            <th>On the bill</th>
            <th className="num">Billed now</th>
            <th className="num">Should be</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.ref}>
              <td>{l.ref === "room" ? `Room charges after discount (${bill.nights} night${bill.nights > 1 ? "s" : ""})` : l.description}</td>
              <td className="num">{money2(l.amount, cur)}</td>
              <td className="w-36">
                <Input type="number" min={0} aria-label={`${l.description} should be`} value={amounts[l.ref] ?? ""} onChange={(e) => setAmounts({ ...amounts, [l.ref]: e.target.value })} className="w-32 text-right" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {added.map((a) => (
        <div key={a.key} className="mt-2 flex items-center gap-2">
          <Select value={a.category} onChange={(e) => setAdded(added.map((x) => (x.key === a.key ? { ...x, category: e.target.value } : x)))} className="w-36" options={CHARGE_CATEGORIES.map((c) => ({ value: c, label: label(c) }))} />
          <Input value={a.description} onChange={(e) => setAdded(added.map((x) => (x.key === a.key ? { ...x, description: e.target.value } : x)))} placeholder="What was missed?" />
          <Input type="number" min={0} value={a.amount} onChange={(e) => setAdded(added.map((x) => (x.key === a.key ? { ...x, amount: e.target.value } : x)))} placeholder="Amount" className="w-32 text-right" />
          <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setAdded(added.filter((x) => x.key !== a.key))} />
        </div>
      ))}
      <Button size="sm" className="mt-2" icon={<Plus className="size-3.5" />} onClick={() => setAdded([...added, { key: Date.now(), category: "food", description: "", amount: "" }])}>
        Add something that was missed
      </Button>
      <Field label="Reason" required className="mt-3" hint="Printed on the note">
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Charged for one night too many" maxLength={300} />
      </Field>
      <div className="mt-3 rounded-md bg-slate-50 px-3 py-2">
        {drafts.map((d) => (
          <Row key={d.kind} label={`${d.kind === "credit" ? "Credit note" : "Debit note"} (with GST ${money2(d.roomTax + d.extrasTax, cur)})`}>
            {d.kind === "credit" ? "− " : "+ "}
            {money2(d.totalAmount, cur)}
          </Row>
        ))}
        <Row label="Bill after this" strong>
          {money2(booking.folio.netTotal + change, cur)}
        </Row>
        <Row label={balance >= 0 ? "Guest has to pay" : "You give back"}>{money2(Math.abs(balance), cur)}</Row>
      </div>
      <div className="mt-3">
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Modal>
  );
}

/** The credit and debit notes on a bill, on the booking page. */
export function BillNotes({ booking }: { booking: FullBooking }) {
  const { settings } = useApp();
  if (!booking.notesIssued.length) return null;
  return (
    <div className="mt-4 border-t border-slate-100 pt-3">
      <p className="mb-1 text-[12px] font-semibold tracking-wide text-slate-500 uppercase">Corrections</p>
      {booking.notesIssued.map((n) => (
        <div key={n.id} className="flex items-center justify-between gap-3 py-1 text-[13px]">
          <span>
            <Badge tone={n.kind === "credit" ? "green" : "amber"}>{n.kind === "credit" ? "Credit note" : "Debit note"}</Badge> <b className="font-medium">{n.noteNumber}</b>{" "}
            <span className="text-slate-500">
              {formatDate(n.noteDate)} · {n.reason} · {n.createdBy}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <span className="tabular">
              {n.kind === "credit" ? "− " : "+ "}
              {money2(n.totalAmount, settings?.currency)}
            </span>
            <Button size="sm" variant="ghost" icon={<Printer className="size-3.5" />} onClick={() => void bridge().openPrint(`/print/note/${booking.id}_${n.id}`)}>
              Print
            </Button>
          </span>
        </div>
      ))}
    </div>
  );
}
