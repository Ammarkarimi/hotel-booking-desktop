// Money going out: salaries, electricity, groceries, repairs… The owner sees every cost and the
// profit in Reports; front-desk staff see and add only their own.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Download, Pencil, Plus, ReceiptText, Trash2, TrendingUp } from "lucide-react";
import { api, errorText, saveCsv } from "../api";
import { useApp } from "../state";
import { Button, Confirm, Empty, ErrorNote, Field, Input, Loading, Modal, Page, PageHeader, Panel, Row, Select, Textarea, cx, useLoad } from "../components/ui";
import { addDays, formatDate, formatShortDate, monthStart, todayKey } from "../../shared/dates";
import { EXPENSE_CATEGORIES, EXPENSE_METHODS, expenseLabel } from "../../shared/expenses";
import { label, money, money2 } from "../../shared/format";
import type { Expense } from "../../shared/types";

export function Expenses() {
  const navigate = useNavigate();
  const { settings, toast, can } = useApp();
  const today = todayKey();
  const lastMonth = addDays(monthStart(today), -1);
  const [from, setFrom] = useState(monthStart(today));
  const [to, setTo] = useState(today);
  const [category, setCategory] = useState("");
  const [edit, setEdit] = useState<Partial<Expense> | null>(null);
  const [remove, setRemove] = useState<Expense | null>(null);
  const { data, error, reload } = useLoad(() => api<Expense[]>("expenses.list", { from, to }), [from, to]);
  const cur = settings?.currency;
  const rows = (data ?? []).filter((e) => !category || e.category === category);
  const sumBy = (key: "category" | "method") => {
    const m = new Map<string, number>();
    for (const e of rows) m.set(e[key], (m.get(e[key]) ?? 0) + e.amount);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const quick = [
    { label: "Today", from: today, to: today },
    { label: "Last 7 days", from: addDays(today, -6), to: today },
    { label: "This month", from: monthStart(today), to: today },
    { label: "Last month", from: monthStart(lastMonth), to: lastMonth },
  ];
  return (
    <Page>
      <PageHeader
        title="Expenses"
        subtitle={can("reports") ? "What the hotel spends. Reports → Profit shows what is left." : "Write down what you pay out. You see the costs you added."}
        actions={
          <>
            {can("reports") && (
              <Button icon={<TrendingUp className="size-4" />} onClick={() => navigate("/reports?tab=profit")}>
                See profit
              </Button>
            )}
            <Button icon={<Download className="size-4" />} disabled={!rows.length} onClick={() => saveCsv(`expenses-${from}-to-${to}.csv`, ["Date", "Kind", "Spent on", "Notes", "Paid by", "Added by", "Amount"], rows.map((e) => [e.date, expenseLabel(e.category), e.title, e.description, label(e.method), e.addedBy, e.amount]))}>
              Excel (CSV)
            </Button>
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEdit({})}>
              Add expense
            </Button>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {quick.map((q) => (
          <Button key={q.label} size="sm" variant={from === q.from && to === q.to ? "primary" : "secondary"} onClick={() => (setFrom(q.from), setTo(q.to))}>
            {q.label}
          </Button>
        ))}
        <Input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className="ml-2 w-40" />
        <span className="text-slate-400">–</span>
        <Input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className="w-40" />
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-48" options={[{ value: "", label: "All kinds" }, ...EXPENSE_CATEGORIES.map((c) => ({ value: c, label: expenseLabel(c) }))]} />
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_300px]">
        <Panel title={`${rows.length} expense${rows.length === 1 ? "" : "s"}`} padded={false}>
          {!data && !error ? (
            <Loading />
          ) : rows.length === 0 ? (
            <Empty icon={<ReceiptText />} title="No expenses in these dates" text="Add salaries, electricity, groceries, repairs and other costs as you pay them." />
          ) : (
            <div className="max-h-[calc(100vh-260px)] overflow-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Kind</th>
                    <th>Spent on</th>
                    <th>Paid by</th>
                    <th>Added by</th>
                    <th className="num">Amount</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((e) => (
                    <tr key={e.id}>
                      <td title={formatDate(e.date)}>{formatShortDate(e.date)}</td>
                      <td className="text-slate-600">{expenseLabel(e.category)}</td>
                      <td>
                        <span className="font-medium">{e.title}</span>
                        {e.description && <span className="block text-[11.5px] text-slate-500">{e.description}</span>}
                      </td>
                      <td className="text-slate-600">{label(e.method)}</td>
                      <td className="text-slate-500">{e.addedBy}</td>
                      <td className="num font-medium">{money2(e.amount, cur)}</td>
                      <td className="w-16 whitespace-nowrap">
                        {e.canEdit && (
                          <>
                            <button className="p-1 text-slate-400 hover:text-brand-700" title="Change" onClick={() => setEdit(e)}>
                              <Pencil className="size-3.5" />
                            </button>
                            <button className="p-1 text-slate-400 hover:text-red-600" title="Delete" onClick={() => setRemove(e)}>
                              <Trash2 className="size-3.5" />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <div className="space-y-4">
          <Panel title="Total">
            <p className="tabular text-[22px] font-semibold">{money2(rows.reduce((s, e) => s + e.amount, 0), cur)}</p>
          </Panel>
          {(["category", "method"] as const).map((k) => (
            <Panel key={k} title={k === "category" ? "By kind" : "Paid by"}>
              {sumBy(k).map(([c, v]) => (
                <Row key={c} label={k === "category" ? expenseLabel(c) : label(c)}>
                  {money(v, cur)}
                </Row>
              ))}
              {rows.length === 0 && <p className="text-[13px] text-slate-400">—</p>}
            </Panel>
          ))}
        </div>
      </div>
      <ExpenseDialog
        value={edit}
        onClose={() => setEdit(null)}
        onSaved={() => {
          setEdit(null);
          toast("Expense saved");
          reload();
        }}
      />
      <Confirm
        open={!!remove}
        onClose={() => setRemove(null)}
        danger
        title="Delete this expense?"
        message={remove ? `${remove.title}, ${money2(remove.amount, cur)}` : ""}
        confirmText="Delete"
        onConfirm={async () => {
          try {
            await api("expenses.delete", { id: remove!.id });
            toast("Expense deleted");
            reload();
          } catch (e) {
            toast(errorText(e), "error");
          }
          setRemove(null);
        }}
      />
    </Page>
  );
}

function ExpenseDialog({ value, onClose, onSaved }: { value: Partial<Expense> | null; onClose: () => void; onSaved: () => void }) {
  const today = todayKey();
  const [v, setV] = useState({ date: today, category: "supplies", title: "", description: "", amount: "", method: "cash" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!value) return;
    setError("");
    setV({ date: value.date ?? today, category: value.category ?? "supplies", title: value.title ?? "", description: value.description ?? "", amount: value.amount ? String(value.amount) : "", method: value.method ?? "cash" });
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof typeof v, x: string) => setV({ ...v, [k]: x });
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await api("expenses.save", { ...v, id: value?.id, amount: Number(v.amount) });
      onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={!!value}
      onClose={onClose}
      width={560}
      title={value?.id ? "Change expense" : "Add an expense"}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={save}>
            Save expense
          </Button>
        </>
      }
    >
      <p className="mb-1.5 text-[12.5px] font-medium text-slate-700">What kind of cost?</p>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {EXPENSE_CATEGORIES.map((c) => (
          <button key={c} type="button" onClick={() => set("category", c)} className={cx("rounded-md border px-2.5 py-1 text-[12.5px]", v.category === c ? "border-brand-600 bg-brand-50 font-medium text-brand-800" : "border-slate-200 text-slate-700 hover:border-brand-400")}>
            {expenseLabel(c)}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Spent on" required className="col-span-2">
          <Input value={v.title} onChange={(e) => set("title", e.target.value)} placeholder="Electricity bill, cook's salary, 20 kg rice…" autoFocus />
        </Field>
        <Field label="Amount" required>
          <Input type="number" min={0} value={v.amount} onChange={(e) => set("amount", e.target.value)} />
        </Field>
        <Field label="Paid by" hint={v.method === "cash" ? "Taken off the cash to hand over in your shift" : undefined}>
          <Select value={v.method} onChange={(e) => set("method", e.target.value)} options={EXPENSE_METHODS.map((m) => ({ value: m, label: label(m) }))} />
        </Field>
        <Field label="Date">
          <Input type="date" value={v.date} max={today} onChange={(e) => set("date", e.target.value)} />
        </Field>
        <Field label="Notes" className="col-span-2">
          <Textarea rows={2} value={v.description} onChange={(e) => set("description", e.target.value)} placeholder="Bill number, shop name… (optional)" />
        </Field>
      </div>
      <div className="mt-3">
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Modal>
  );
}
