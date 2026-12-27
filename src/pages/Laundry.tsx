// Laundry: clothes taken from guests (added to the room's bill) and whether they were given back.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Plus, Shirt, Undo2 } from "lucide-react";
import { api, errorText } from "../api";
import { useApp } from "../state";
import { Badge, Button, Empty, ErrorNote, Field, Input, Loading, Modal, Page, PageHeader, Panel, Select, StatusBadge, useLoad } from "../components/ui";
import { formatShortDate } from "../../shared/dates";
import { money, money2 } from "../../shared/format";
import type { FullBooking } from "../../shared/types";
import { stayingOptions, type Staying } from "./FoodMenu";

interface LaundryRow {
  id: string;
  bookingId: string;
  number: number;
  status: string;
  roomNumber: string;
  guestName: string;
  phone: string;
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  date: string;
  addedBy: string | null;
  returnedAt: string | null;
  returnedBy: string | null;
}

export function Laundry() {
  const navigate = useNavigate();
  const { settings, toast } = useApp();
  const [add, setAdd] = useState(false);
  const { data, reload } = useLoad(() => api<{ rows: LaundryRow[]; lastRate: number | null }>("laundry.list"), []);
  if (!data) return <Loading />;
  const cur = settings?.currency;
  const open = data.rows.filter((r) => !r.returnedAt);
  const done = data.rows.filter((r) => r.returnedAt).slice(0, 100);
  const mark = async (id: string, returned: boolean) => {
    try {
      await api("laundry.returned", { id, returned });
      toast(returned ? "Marked as returned" : "Moved back to not returned");
      reload();
    } catch (e) {
      toast(errorText(e), "error");
    }
  };
  const table = (rows: LaundryRow[], returned: boolean) => (
    <table className="tbl">
      <thead>
        <tr>
          <th>Room</th>
          <th>Guest</th>
          <th>Clothes</th>
          <th className="num">Pieces</th>
          <th className="num">Amount</th>
          <th>{returned ? "Returned" : "Given"}</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td className="font-semibold">{r.roomNumber}</td>
            <td>
              <button className="font-medium text-brand-700 hover:underline" onClick={() => navigate(`/bookings/${r.bookingId}`)}>
                {r.guestName}
              </button>
              {r.status === "checked_out" && !returned ? (
                <span className="ml-1.5">
                  <Badge tone="red">Guest has left</Badge> <span className="text-[12px] text-slate-500">{r.phone}</span>
                </span>
              ) : (
                r.status !== "checked_in" && <span className="ml-1.5"><StatusBadge status={r.status} /></span>
              )}
            </td>
            <td>{r.description.replace(/^Laundry: /, "")}</td>
            <td className="num">{r.quantity}</td>
            <td className="num">{money2(r.amount, cur)}</td>
            <td className="text-slate-600">
              {formatShortDate(returned ? r.returnedAt! : r.date)} <span className="text-[12px] text-slate-400">{returned ? r.returnedBy : r.addedBy}</span>
            </td>
            <td className="w-36 text-right">
              {returned ? (
                <Button size="sm" variant="ghost" icon={<Undo2 className="size-3.5" />} onClick={() => mark(r.id, false)}>
                  Not returned
                </Button>
              ) : (
                <Button size="sm" variant="success" icon={<Check className="size-3.5" />} onClick={() => mark(r.id, true)}>
                  Returned
                </Button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <Page>
      <PageHeader
        title="Laundry"
        subtitle="Clothes taken from guests go on the room's bill. Mark them when they are given back."
        actions={
          <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdd(true)}>
            Take laundry
          </Button>
        }
      />
      <div className="space-y-4">
        <Panel title={`To give back (${open.length})`} padded={false}>
          {open.length ? table(open, false) : <Empty icon={<Shirt />} title="Nothing to give back" text="Laundry you take from guests is listed here until it is returned." />}
        </Panel>
        {done.length > 0 && (
          <Panel title="Returned" padded={false}>
            <div className="max-h-[45vh] overflow-auto">{table(done, true)}</div>
          </Panel>
        )}
      </div>
      <LaundryDialog open={add} onClose={() => setAdd(false)} lastRate={data.lastRate} onDone={reload} />
    </Page>
  );
}

/** On a booking the room is known; on the Laundry page it is chosen here. */
export function LaundryDialog({ open, onClose, booking, lastRate, onDone }: { open: boolean; onClose: () => void; booking?: FullBooking; lastRate?: number | null; onDone: (b: FullBooking) => void }) {
  const { settings, toast } = useApp();
  const [staying, setStaying] = useState<Staying[]>([]);
  const [bookingId, setBookingId] = useState("");
  const [pieces, setPieces] = useState("");
  const [rate, setRate] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setBookingId(booking?.id ?? "");
    setPieces("");
    setNote("");
    setError("");
    if (!booking) void api<Staying[]>("services.staying").then(setStaying);
    if (lastRate !== undefined) setRate(lastRate ? String(lastRate) : "");
    else void api<{ lastRate: number | null }>("laundry.list").then((d) => setRate(d.lastRate ? String(d.lastRate) : ""));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = (Number(pieces) || 0) * (Number(rate) || 0);
  const save = async () => {
    if (!bookingId) return setError("Please choose the room");
    if (rate === "") return setError("Please enter the price per piece");
    setBusy(true);
    setError("");
    try {
      const b = await api<FullBooking>("laundry.add", { bookingId, pieces: Number(pieces), rate: Number(rate), note });
      toast(`Laundry added to the bill of room ${b.room.roomNumber}`);
      onDone(b);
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
      title="Take laundry"
      subtitle={booking ? `Room ${booking.room.roomNumber} · ${booking.guestName}` : "It goes on the room's bill"}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={save}>
            Add to bill {total ? money(total, settings?.currency) : ""}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        {!booking && (
          <Field label="Room" required className="col-span-2">
            <Select value={bookingId} onChange={(e) => setBookingId(e.target.value)} options={stayingOptions(staying)} />
          </Field>
        )}
        <Field label="Number of clothes" required>
          <Input type="number" min={1} value={pieces} onChange={(e) => setPieces(e.target.value)} autoFocus />
        </Field>
        <Field label="Price per piece" required hint={settings?.taxMode === "none" ? undefined : "Before GST"}>
          <Input type="number" min={0} value={rate} onChange={(e) => setRate(e.target.value)} />
        </Field>
        <Field label="What clothes?" className="col-span-2" hint="Printed on the bill, and helps when giving them back">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="3 shirts, 2 trousers" maxLength={100} />
        </Field>
      </div>
      <div className="mt-3">
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Modal>
  );
}
