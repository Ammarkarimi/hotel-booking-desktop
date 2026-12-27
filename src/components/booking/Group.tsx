// Rooms booked together: the list on the booking page, and one payment for the whole group.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { IndianRupee, Plus, Printer } from "lucide-react";
import { api, bridge, errorText } from "../../api";
import { useApp } from "../../state";
import { Button, ErrorNote, Field, Input, Modal, Panel, Row, Select, StatusBadge, cx } from "../ui";
import { PAYMENT_METHODS, label, money, money2 } from "../../../shared/format";
import type { FullBooking } from "../../../shared/types";

export function GroupPanel({ booking, onPay }: { booking: FullBooking; onPay: () => void }) {
  const navigate = useNavigate();
  const { settings } = useApp();
  const g = booking.group;
  if (!g) return null;
  const cur = settings?.currency;
  return (
    <Panel
      title={`Group: ${g.name}`}
      subtitle={`${g.rooms.length} rooms · ${g.adults} adults${g.children ? `, ${g.children} children` : ""}`}
      padded={false}
      actions={
        <>
          <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => navigate(`/bookings/new?join=${booking.id}`)}>
            Add a room
          </Button>
          <Button size="sm" icon={<Printer className="size-3.5" />} onClick={() => void bridge().openPrint(`/print/group/${booking.id}`)}>
            Group bill
          </Button>
          <Button size="sm" variant="success" icon={<IndianRupee className="size-3.5" />} onClick={onPay}>
            Group payment
          </Button>
        </>
      }
    >
      <table className="tbl">
        <thead>
          <tr>
            <th>Room</th>
            <th>Booking</th>
            <th>Status</th>
            <th className="num">Total</th>
            <th className="num">Paid</th>
            <th className="num">Balance</th>
          </tr>
        </thead>
        <tbody>
          {g.rooms.map((r) => (
            <tr key={r.id} className={cx("clickable", r.id === booking.id && "bg-brand-50")} onClick={() => navigate(`/bookings/${r.id}`)}>
              <td className="font-semibold">
                {r.roomNumber} <span className="font-normal text-slate-500">{label(r.roomType)}</span>
              </td>
              <td className="text-brand-700">#{r.number}</td>
              <td>
                <StatusBadge status={r.status} />
              </td>
              <td className="num">{money2(r.total, cur)}</td>
              <td className="num">{money2(r.paid, cur)}</td>
              <td className="num">{r.status === "cancelled" || r.status === "no_show" ? "—" : money2(r.balance, cur)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <td className="px-3 py-2" colSpan={3}>
              Whole group
            </td>
            <td className="num px-3">{money2(g.total, cur)}</td>
            <td className="num px-3">{money2(g.paid, cur)}</td>
            <td className={cx("num px-3", g.balance >= 1 && "text-red-600")}>{money2(g.balance, cur)}</td>
          </tr>
        </tfoot>
      </table>
    </Panel>
  );
}

export function GroupPaymentDialog({ open, onClose, booking, onDone }: { open: boolean; onClose: () => void; booking: FullBooking; onDone: (b: FullBooking) => void }) {
  const { settings, toast } = useApp();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [reference, setReference] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const g = booking.group;
  useEffect(() => {
    if (!open || !g) return;
    setAmount(g.balance > 0 ? String(g.balance) : "");
    setReference("");
    setError("");
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!g) return null;
  const cur = settings?.currency;
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      onDone(await api<FullBooking>("groups.pay", { bookingId: booking.id, amount: Number(amount), method, reference }));
      toast("Payment saved for the group");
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
      width={460}
      title="Payment for the whole group"
      subtitle={`${g.name} · ${g.rooms.length} rooms`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="success" loading={busy} onClick={save}>
            Save payment{Number(amount) ? ` of ${money(Number(amount), cur)}` : ""}
          </Button>
        </>
      }
    >
      <div className="mb-3 rounded-md bg-slate-50 px-3 py-2">
        <Row label="All rooms">{money2(g.total, cur)}</Row>
        <Row label="Paid so far">{money2(g.paid, cur)}</Row>
        <Row label={g.balance >= 0 ? "Balance to pay" : "Paid too much"} strong>
          {money2(Math.abs(g.balance), cur)}
        </Row>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount" required>
          <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </Field>
        <Field label="Paid by">
          <Select value={method} onChange={(e) => setMethod(e.target.value)} options={PAYMENT_METHODS.map((m) => ({ value: m, label: label(m) }))} />
        </Field>
        <Field label="Reference" className="col-span-2" hint="The money is shared over the rooms by itself, first booking first">
          <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="UPI / card transaction number (optional)" />
        </Field>
      </div>
      <div className="mt-3">
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Modal>
  );
}
