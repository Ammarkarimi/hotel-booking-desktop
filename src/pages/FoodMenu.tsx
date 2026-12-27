// The food menu: take an order for a room, and (owner and manager) change the dishes and prices.
import { useState } from "react";
import { Link } from "react-router-dom";
import { Pencil, Plus, Trash2, UtensilsCrossed } from "lucide-react";
import { api, errorText } from "../api";
import { useApp } from "../state";
import { Badge, Button, Empty, ErrorNote, Field, Input, Loading, Modal, Note, Page, PageHeader, Panel, Row, Select, Tabs, Toggle, useLoad } from "../components/ui";
import { MenuPicker, orderItems, type Order } from "../components/FoodOrder";
import { menuSections, orderLines } from "../../shared/menu";
import { money, money2 } from "../../shared/format";
import type { FullBooking, MenuItem } from "../../shared/types";

export interface Staying {
  id: string;
  number: number;
  roomNumber: string;
  guestName: string;
}
export const stayingOptions = (list: Staying[]) => [{ value: "", label: "Choose the room…" }, ...list.map((s) => ({ value: s.id, label: `${s.roomNumber} · ${s.guestName}` }))];

export function FoodMenu() {
  const { toast, can } = useApp();
  const [tab, setTab] = useState<"order" | "edit">("order");
  const { data: menu, setData } = useLoad(() => api<MenuItem[]>("menu.list"), []);
  if (!menu) return <Loading />;
  const change = async (method: string, args?: unknown) => {
    try {
      setData(await api<MenuItem[]>(method, args));
      return "";
    } catch (e) {
      toast(errorText(e), "error");
      return errorText(e);
    }
  };
  return (
    <Page>
      <PageHeader title="Food menu" subtitle="Choose the room, click what the guest ordered, and it goes on the room's bill." />
      {can("settings") && <Tabs className="mb-4" tabs={[{ value: "order", label: "Take an order" }, { value: "edit", label: "Dishes & prices", count: menu.length }]} value={tab} onChange={setTab} />}
      {menu.length === 0 && tab === "order" ? (
        <Panel>
          <Empty
            icon={<UtensilsCrossed />}
            title="The food menu is empty"
            text={can("settings") ? "Add your own dishes, or start with a sample menu and change the prices." : "Please ask the owner to add the dishes."}
            action={
              can("settings") && (
                <span className="flex gap-2">
                  <Button variant="primary" onClick={() => change("menu.addSample")}>
                    Start with a sample menu
                  </Button>
                  <Button onClick={() => setTab("edit")}>Add my own dishes</Button>
                </span>
              )
            }
          />
        </Panel>
      ) : tab === "order" ? (
        <TakeOrder menu={menu} />
      ) : (
        <EditMenu menu={menu} change={change} />
      )}
    </Page>
  );
}

function TakeOrder({ menu }: { menu: MenuItem[] }) {
  const { settings, toast } = useApp();
  const { data: staying } = useLoad(() => api<Staying[]>("services.staying"), []);
  const [bookingId, setBookingId] = useState("");
  const [order, setOrder] = useState<Order>({});
  const [last, setLast] = useState<FullBooking | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { lines, total } = orderLines(orderItems(order), menu);
  const cur = settings?.currency;
  const save = async () => {
    if (!bookingId) return setError("Please choose the room");
    setError("");
    setBusy(true);
    try {
      const b = await api<FullBooking>("orders.add", { bookingId, items: orderItems(order) });
      setLast(b);
      setOrder({});
      setBookingId("");
      toast(`${money(total, cur)} added to the bill of room ${b.room.roomNumber}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_340px]">
      <Panel>
        <MenuPicker menu={menu} order={order} onChange={setOrder} />
      </Panel>
      <div>
        <div className="sticky top-4 space-y-3">
          {last && (
            <Note tone="green">
              Added to room {last.room.roomNumber}. <Link className="font-medium underline" to={`/bookings/${last.id}`}>Open the bill</Link>
            </Note>
          )}
          <Panel title="Order">
            <Field label="Room">
              <Select value={bookingId} onChange={(e) => setBookingId(e.target.value)} options={stayingOptions(staying ?? [])} />
            </Field>
            {staying?.length === 0 && <p className="mt-1 text-[12px] text-slate-500">No guest is staying now. Orders go on the bill of a checked-in room.</p>}
            <div className="mt-3">
              {lines.length === 0 && <p className="text-[13px] text-slate-400">Click the dishes the guest ordered.</p>}
              {lines.map((l) => (
                <Row key={l.name} label={`${l.name} × ${l.quantity}`}>
                  {money2(l.amount, cur)}
                </Row>
              ))}
              {lines.length > 0 && (
                <Row label="Total" strong className="mt-1 border-t border-slate-200 pt-2">
                  {money2(total, cur)}
                </Row>
              )}
              {lines.length > 0 && settings?.taxMode !== "none" && <p className="text-[11.5px] text-slate-500">GST of {settings?.extrasTaxRate}% is added on the bill.</p>}
            </div>
            <div className="mt-2">
              <ErrorNote>{error}</ErrorNote>
            </div>
            <Button variant="primary" className="mt-3 w-full" loading={busy} disabled={!lines.length} onClick={save}>
              Add to the room's bill
            </Button>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function EditMenu({ menu, change }: { menu: MenuItem[]; change: (method: string, args?: unknown) => Promise<string> }) {
  const { settings } = useApp();
  const [edit, setEdit] = useState<(Omit<Partial<MenuItem>, "price"> & { price: string }) | null>(null);
  const [error, setError] = useState("");
  const sections = menuSections(menu);
  const open = (m?: MenuItem) => {
    setError("");
    setEdit(m ? { ...m, price: String(m.price) } : { name: "", category: sections[sections.length - 1]?.section ?? "", price: "", active: true });
  };
  return (
    <Panel
      title="Dishes and prices"
      subtitle="Prices are before GST"
      padded={false}
      actions={
        <>
          {!menu.length && (
            <Button size="sm" onClick={() => change("menu.addSample")}>
              Start with a sample menu
            </Button>
          )}
          <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => open()}>
            Add a dish
          </Button>
        </>
      }
    >
      <table className="tbl">
        <thead>
          <tr>
            <th>Dish</th>
            <th>Section</th>
            <th className="num">Price</th>
            <th>Served now</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {sections.flatMap(({ items }) =>
            items.map((m) => (
              <tr key={m.id}>
                <td className="font-medium">{m.name}</td>
                <td className="text-slate-600">{m.category}</td>
                <td className="num">{money2(m.price, settings?.currency)}</td>
                <td>
                  <button title="Click to change" onClick={() => change("menu.save", { ...m, active: !m.active })}>
                    {m.active ? <Badge tone="green">Yes</Badge> : <Badge>No</Badge>}
                  </button>
                </td>
                <td className="w-16 whitespace-nowrap">
                  <button className="p-1 text-slate-400 hover:text-brand-700" title="Change" onClick={() => open(m)}>
                    <Pencil className="size-3.5" />
                  </button>
                  <button className="p-1 text-slate-400 hover:text-red-600" title="Delete" onClick={() => confirm(`Remove ${m.name} from the menu? Bills already made do not change.`) && void change("menu.delete", { id: m.id })}>
                    <Trash2 className="size-3.5" />
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        width={460}
        title={edit?.id ? "Change dish" : "Add a dish"}
        footer={
          <>
            <Button onClick={() => setEdit(null)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={async () => {
                const problem = await change("menu.save", { ...edit, price: Number(edit!.price) });
                setError(problem);
                if (!problem) setEdit(null);
              }}
            >
              Save dish
            </Button>
          </>
        }
      >
        {edit && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name" required className="col-span-2">
              <Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Masala dosa" autoFocus />
            </Field>
            <Field label="Section">
              <Input list="menu-sections" value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })} placeholder="Breakfast" />
              <datalist id="menu-sections">
                {sections.map((s) => (
                  <option key={s.section} value={s.section} />
                ))}
              </datalist>
            </Field>
            <Field label="Price" required>
              <Input type="number" min={0} value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value })} />
            </Field>
            <div className="col-span-2">
              <Toggle checked={!!edit.active} onChange={(x) => setEdit({ ...edit, active: x })} label="Served now" hint="Switch off when a dish is not available" />
            </div>
          </div>
        )}
        <div className="mt-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      </Modal>
    </Panel>
  );
}
