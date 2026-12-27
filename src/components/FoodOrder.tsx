// Choosing dishes from the food menu, used on the Food menu page and on a booking ("Order food").
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Minus, Plus, UtensilsCrossed } from "lucide-react";
import { api, errorText } from "../api";
import { useApp } from "../state";
import { Button, Empty, ErrorNote, Loading, Modal, cx, useLoad } from "./ui";
import { menuSections, orderLines } from "../../shared/menu";
import { money } from "../../shared/format";
import type { FullBooking, MenuItem } from "../../shared/types";

export type Order = Record<string, number>;
export const orderItems = (o: Order) => Object.entries(o).map(([menuItemId, quantity]) => ({ menuItemId, quantity }));

export function MenuPicker({ menu, order, onChange }: { menu: MenuItem[]; order: Order; onChange: (o: Order) => void }) {
  const { settings } = useApp();
  const add = (id: string, n: number) => {
    const next = { ...order, [id]: Math.max(0, (order[id] ?? 0) + n) };
    if (!next[id]) delete next[id];
    onChange(next);
  };
  return (
    <div className="space-y-3">
      {menuSections(menu.filter((m) => m.active)).map(({ section, items }) => (
        <div key={section}>
          <p className="mb-1.5 text-[12px] font-semibold tracking-wide text-slate-500 uppercase">{section}</p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-2">
            {items.map((m) => {
              const n = order[m.id] ?? 0;
              return (
                <div key={m.id} className={cx("flex items-center justify-between gap-2 rounded-md border p-2", n ? "border-brand-600 bg-brand-50" : "border-slate-200 bg-white")}>
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => add(m.id, 1)}>
                    <span className="block truncate text-[13px] font-medium">{m.name}</span>
                    <span className="tabular text-[12px] text-slate-500">{money(m.price, settings?.currency)}</span>
                  </button>
                  {n > 0 && (
                    <>
                      <button type="button" aria-label={`One less ${m.name}`} onClick={() => add(m.id, -1)} className="rounded border border-slate-300 bg-white p-1 hover:bg-slate-50">
                        <Minus className="size-3.5" />
                      </button>
                      <b className="tabular w-5 text-center text-[13.5px]">{n}</b>
                    </>
                  )}
                  <button type="button" aria-label={`Add ${m.name}`} onClick={() => add(m.id, 1)} className="rounded border border-slate-300 bg-white p-1 hover:bg-slate-50">
                    <Plus className="size-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export function OrderFoodDialog({ open, onClose, booking, onDone }: { open: boolean; onClose: () => void; booking: FullBooking; onDone: (b: FullBooking) => void }) {
  const { settings, toast, can } = useApp();
  const { data: menu, reload } = useLoad(() => api<MenuItem[]>("menu.list"), []);
  const [order, setOrder] = useState<Order>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setOrder({});
    setError("");
    reload();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = orderLines(orderItems(order), menu ?? []).total;
  const save = async () => {
    setBusy(true);
    try {
      onDone(await api<FullBooking>("orders.add", { bookingId: booking.id, items: orderItems(order) }));
      toast(`Food added to the bill of room ${booking.room.roomNumber}`);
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
      width={760}
      title="Order food"
      subtitle={`Room ${booking.room.roomNumber} · ${booking.guestName}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!total} onClick={save}>
            Add to bill {total ? money(total, settings?.currency) : ""}
          </Button>
        </>
      }
    >
      {!menu ? (
        <Loading />
      ) : menu.some((m) => m.active) ? (
        <MenuPicker menu={menu} order={order} onChange={setOrder} />
      ) : (
        <Empty icon={<UtensilsCrossed />} title="The food menu is empty" text={can("settings") ? "Add your dishes and prices first." : "Please ask the owner to add the dishes."} action={can("settings") && <Link className="text-[13px] font-medium text-brand-700 underline" to="/menu">Open the food menu</Link>} />
      )}
      <div className="mt-3">
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Modal>
  );
}
