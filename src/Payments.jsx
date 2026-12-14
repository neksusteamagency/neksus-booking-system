import { useState } from "react";
import { Modal, Field } from "./ui.jsx";
import { money, iso, shortDate, outstanding, paidFor, payLabel, clientName, METHODS } from "./store.js";

function PayForm({ item, refund, max, onSave, onClose }) {
  const [f, setF] = useState({ amount: max, method: "cash", date: iso(new Date()), note: "" });
  const [err, setErr] = useState("");
  const save = () => {
    const amt = Math.round(Number(f.amount) * 100) / 100;
    if (!(amt > 0)) return setErr("Enter an amount greater than zero.");
    if (amt > max + 0.001) return setErr(`The most you can ${refund ? "refund" : "record"} here is ${money(max)}.`);
    if (!f.date) return setErr("Choose a date.");
    onSave({ [item.kind === "package" ? "clientPackageId" : "apptId"]: item.id, clientId: item.clientId || "", amount: refund ? -amt : amt, method: f.method, date: f.date, note: f.note.trim() || (refund ? "Refund" : "") });
  };
  return (
    <Modal title={refund ? "Refund" : "Record payment"} onClose={onClose}>
      <div className="form">
        <p><strong>{item.who}</strong><br /><small className="hint">{item.label}</small></p>
        <div className="two">
          <Field label={`Amount ($) · max ${money(max)}`}><input type="number" min="0" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label="Method"><select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        </div>
        <Field label="Date"><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Note"><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        {err && <p className="error" role="alert">{err}</p>}
        <div className="form-actions"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save}>{refund ? "Refund" : "Save payment"}</button></div>
      </div>
    </Modal>
  );
}

export default function Payments({ db, store, isOwner }) {
  const [form, setForm] = useState(null);
  const today = iso(new Date()), month = today.slice(0, 7);
  const net = (f) => db.payments.filter(f).reduce((n, p) => n + p.amount, 0);
  const owed = outstanding(db);
  const recent = [...db.payments].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 50);
  const stats = [
    { label: "Collected today", value: money(net((p) => p.date === today)), note: "After refunds" },
    { label: "Collected this month", value: money(net((p) => p.date.startsWith(month))), note: `${db.payments.filter((p) => p.date.startsWith(month)).length} payments` },
    { label: "Outstanding", value: money(owed.reduce((n, o) => n + o.due, 0)), note: `${owed.length} unpaid item${owed.length === 1 ? "" : "s"}` },
  ];
  const save = (v) => { store.set("payments", { ...form.base, ...v }); setForm(null); };
  const refundOf = (p) => {
    const kind = p.clientPackageId ? "package" : "appointment", id = p.clientPackageId || p.apptId;
    return { kind, id, clientId: p.clientId, who: clientName(db, p.clientId), label: payLabel(db, p) };
  };
  const removePay = (p) => window.confirm("Delete this payment record?") && store.del("payments", p.id);

  return (
    <>
      <section className="stats three-stats">{stats.map((s) => <article key={s.label} className="stat"><small>{s.label}</small><strong>{s.value}</strong><span>{s.note}</span></article>)}</section>
      <article className="card">
        <div className="card-head"><h2>Outstanding · {owed.length}</h2></div>
        {owed.length === 0 ? <p className="empty">Everything completed has been paid.</p> : (
          <table><thead><tr><th>Client</th><th>For</th><th>Balance due</th><th /></tr></thead>
            <tbody>{owed.map((o) => (
              <tr key={o.kind + o.id}><td className="id">{o.who}</td><td>{o.label}</td><td>{money(o.due)}</td>
                <td className="row-act"><button className="btn-primary small-btn" onClick={() => setForm({ item: o, max: o.due, base: { kind: o.kind } })}>Record payment</button></td></tr>))}
            </tbody></table>)}
      </article>
      <article className="card">
        <div className="card-head"><h2>Recent payments</h2></div>
        {recent.length === 0 ? <p className="empty">No payments recorded yet.</p> : (
          <table><thead><tr><th>Date</th><th>Client</th><th>For</th><th>Method</th><th>Amount</th><th /></tr></thead>
            <tbody>{recent.map((p) => (
              <tr key={p.id}><td className="id">{shortDate(p.date)}</td><td>{clientName(db, p.clientId)}</td><td>{payLabel(db, p)}{p.note && <small className="hint"> · {p.note}</small>}</td><td>{METHODS[p.method] || p.method}</td>
                <td className={p.amount < 0 ? "neg" : ""}>{money(p.amount)}</td>
                <td className="row-act">{isOwner && p.amount > 0 && <button className="btn-ghost small" onClick={() => { const it = refundOf(p); setForm({ item: it, refund: true, max: paidFor(db, p.clientPackageId ? "clientPackageId" : "apptId", it.id), base: { kind: it.kind } }); }}>Refund</button>}
                  {isOwner && <button className="btn-ghost small danger" onClick={() => removePay(p)}>Delete</button>}</td></tr>))}
            </tbody></table>)}
      </article>
      {form && <PayForm item={form.item} refund={form.refund} max={form.max} onClose={() => setForm(null)} onSave={save} />}
    </>
  );
}
