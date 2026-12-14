import { useState } from "react";
import { Modal, Field } from "./ui.jsx";
import { money, iso, addDays, shortDate, pkgStats, paidFor, digits, phoneKey, METHODS } from "./store.js";

function TypeForm({ db, mode, initial, onSave, onClose }) {
  const [f, setF] = useState({ name: "", sessions: "", price: "", serviceIds: [], ...initial });
  const [err, setErr] = useState("");
  const toggle = (id) => setF((p) => ({ ...p, serviceIds: p.serviceIds.includes(id) ? p.serviceIds.filter((x) => x !== id) : [...p.serviceIds, id] }));
  const save = () => {
    const sessions = Number(f.sessions), price = Number(f.price);
    if (!f.name.trim()) return setErr("Name is required.");
    if (!Number.isInteger(sessions) || sessions < 1) return setErr("Sessions must be a whole number, at least 1.");
    if (f.price === "" || !(price >= 0)) return setErr("Enter a valid price.");
    if (!f.serviceIds.length) return setErr("Choose what the package covers.");
    onSave({ ...f, name: f.name.trim(), sessions, price });
  };
  return (
    <Modal title={f.id ? "Edit package" : "New package"} onClose={onClose}>
      <div className="form">
        <Field label="Name *"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. 10 sessions" /></Field>
        <div className="two">
          <Field label="Sessions *"><input type="number" min="1" step="1" value={f.sessions} onChange={(e) => setF({ ...f, sessions: e.target.value })} /></Field>
          <Field label="Price ($) *"><input type="number" min="0" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
        </div>
        {mode === "single" ? (
          <Field label="Service *"><select value={f.serviceIds[0] || ""} onChange={(e) => setF({ ...f, serviceIds: e.target.value ? [e.target.value] : [] })}><option value="">Select a service…</option>{db.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        ) : (
          <div className="field"><span>Covers these services *</span>{db.services.map((s) => <label key={s.id} className="check"><input type="checkbox" checked={f.serviceIds.includes(s.id)} onChange={() => toggle(s.id)} /> {s.name}</label>)}</div>)}
        {err && <p className="error" role="alert">{err}</p>}
        <div className="form-actions"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save}>Save</button></div>
      </div>
    </Modal>
  );
}

export function SellForm({ db, expiryDays, init, onSave, onClose }) {
  const today = iso(new Date());
  const [f, setF] = useState({ clientId: "", typeId: db.packageTypes[0]?.id || "", price: db.packageTypes[0]?.price ?? "", paid: db.packageTypes[0]?.price ?? "", method: "cash", date: today, ...init });
  const [err, setErr] = useState("");
  const t = db.packageTypes.find((x) => x.id === f.typeId);
  const expires = f.date && expiryDays > 0 ? addDays(f.date, expiryDays) : "";
  const save = () => {
    if (!f.clientId) return setErr("Choose a client.");
    if (!t) return setErr("Choose a package.");
    if (f.price === "" || !(Number(f.price) >= 0)) return setErr("Enter a valid price.");
    if (f.paid === "" || !(Number(f.paid) >= 0) || Number(f.paid) > Number(f.price)) return setErr("Paid now must be between 0 and the price.");
    if (!f.date) return setErr("Choose a purchase date.");
    onSave({ clientId: f.clientId, typeId: t.id, name: t.name, serviceIds: t.serviceIds, total: t.sessions, price: Number(f.price), purchasedAt: f.date, expiresAt: expires }, Number(f.paid), f.method);
  };
  return (
    <Modal title="Sell a package" onClose={onClose}>
      <div className="form">
        <Field label="Client *"><select value={f.clientId} onChange={(e) => setF({ ...f, clientId: e.target.value })}><option value="">Select a client…</option>{db.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Package *"><select value={f.typeId} onChange={(e) => { const pr = db.packageTypes.find((x) => x.id === e.target.value)?.price ?? ""; setF({ ...f, typeId: e.target.value, price: pr, paid: pr }); }}>{db.packageTypes.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.sessions} sessions</option>)}</select></Field>
        <div className="two">
          <Field label="Price ($) *"><input type="number" min="0" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value, paid: f.paid === f.price ? e.target.value : f.paid })} /></Field>
          <Field label="Purchase date *"><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        </div>
        <div className="two">
          <Field label="Paid now ($)"><input type="number" min="0" value={f.paid} onChange={(e) => setF({ ...f, paid: e.target.value })} /></Field>
          <Field label="Method"><select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        </div>
        <p className="hint">{expires ? `Expires on ${shortDate(expires)}.` : "This package does not expire."}</p>
        {err && <p className="error" role="alert">{err}</p>}
        <div className="form-actions"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save}>Sell package</button></div>
      </div>
    </Modal>
  );
}

export default function Packages({ db, store, canManage }) {
  const { mode, expiryDays } = db.settings.packages;
  const today = iso(new Date());
  const [typeForm, setTypeForm] = useState(null);
  const [sell, setSell] = useState(null);
  const reqs = (db.requests || []).filter((r) => r.status === "requested");
  const approve = (r) => {
    const client = db.clients.find((c) => phoneKey(c.phone) === phoneKey(r.contact.phone)) || store.set("clients", { name: r.contact.name, phone: r.contact.phone, email: r.contact.email || "" });
    setSell({ request: r, init: { clientId: client.id, typeId: r.typeId, price: r.price, paid: 0 } });
  };
  const svcNames = (ids) => ids.map((id) => db.services.find((s) => s.id === id)?.name || "Removed service").join(", ");
  const cname = (id) => db.clients.find((c) => c.id === id)?.name || "Unknown client";
  const status = (cp, st) => (cp.expiresAt && cp.expiresAt < today ? "Expired" : st.consumed >= cp.total ? "Used up" : st.left <= 0 ? "Fully booked" : "Active");
  const sold = [...db.clientPackages].sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt));
  const removeType = (p) => window.confirm(`Delete "${p.name}"? Packages already sold keep working.`) && store.del("packageTypes", p.id);
  const removeSold = (cp) => {
    if (db.appts.some((a) => a.packageId === cp.id)) return window.alert("This package has appointments linked to it, so it can't be deleted.");
    if (window.confirm("Delete this sold package?")) store.del("clientPackages", cp.id);
  };

  return (
    <>
      <article className="card">
        <div className="card-head"><h2>Package types · {db.packageTypes.length}</h2>{canManage && <button className="btn-primary" disabled={!db.services.length} onClick={() => setTypeForm({})}>New package</button>}</div>
        {db.packageTypes.length === 0 ? <p className="empty">{canManage ? "No packages yet. Create one to start selling." : "No packages have been created yet."}</p> : (
          <table><thead><tr><th>Package</th><th>Covers</th><th>Sessions</th><th>Price</th><th /></tr></thead>
            <tbody>{db.packageTypes.map((p) => (
              <tr key={p.id}><td className="id">{p.name}</td><td>{svcNames(p.serviceIds)}</td><td>{p.sessions}</td><td>{money(p.price)}</td>
                <td className="row-act">{canManage && <><button className="btn-ghost small" onClick={() => setTypeForm(p)}>Edit</button><button className="btn-ghost small danger" onClick={() => removeType(p)}>Delete</button></>}</td></tr>))}
            </tbody></table>)}
      </article>

      <article className="card">
        <div className="card-head"><h2>Sold packages · {sold.length}</h2><button className="btn-primary" disabled={!db.packageTypes.length || !db.clients.length} onClick={() => setSell({})}>Sell package</button></div>
        {sold.length === 0 ? <p className="empty">No packages sold yet.</p> : (
          <table><thead><tr><th>Client</th><th>Package</th><th>Sessions left</th><th>Expires</th><th>Balance</th><th>Status</th><th /></tr></thead>
            <tbody>{sold.map((cp) => {
              const st = pkgStats(db, cp), s = status(cp, st);
              return (
                <tr key={cp.id}><td className="id">{cname(cp.clientId)}</td><td>{cp.name}</td>
                  <td>{Math.max(0, st.left)} / {cp.total}{st.reserved > 0 && <small className="hint"> · {st.reserved} booked</small>}</td>
                  <td>{cp.expiresAt ? shortDate(cp.expiresAt) : "Never"}</td><td>{money(Math.max(0, cp.price - paidFor(db, "clientPackageId", cp.id)))}</td>
                  <td><span className={`badge ${s === "Active" ? "paid" : s === "Fully booked" ? "pending" : "refunded"}`}>{s}</span></td>
                  <td className="row-act"><button className="btn-ghost small danger" onClick={() => removeSold(cp)}>Delete</button></td></tr>);
            })}</tbody></table>)}
      </article>

      {reqs.length > 0 && (
        <article className="card">
          <div className="card-head"><h2>Online requests · {reqs.length}</h2></div>
          <table><thead><tr><th>Customer</th><th>Phone</th><th>Package</th><th>Price</th><th /></tr></thead>
            <tbody>{reqs.map((r) => (
              <tr key={r.id}><td className="id">{r.contact.name}</td><td>{r.contact.phone}</td><td>{r.name}</td><td>{money(r.price)}</td>
                <td className="row-act"><button className="btn-primary small-btn" onClick={() => approve(r)}>Approve & sell</button><button className="btn-ghost small danger" onClick={() => window.confirm("Decline this request?") && store.set("packageRequests", { ...r, status: "declined" })}>Decline</button></td></tr>))}
            </tbody></table>
        </article>)}
      {typeForm && <TypeForm db={db} mode={mode} initial={typeForm} onClose={() => setTypeForm(null)} onSave={(v) => { store.set("packageTypes", v); setTypeForm(null); }} />}
      {sell && <SellForm db={db} expiryDays={expiryDays} init={sell.init} onClose={() => setSell(null)} onSave={(v, paid, method) => { const cp = store.set("clientPackages", sell.request ? { ...v, customerUid: sell.request.customerUid } : v); if (sell.request) store.set("packageRequests", { ...sell.request, status: "approved" }); if (paid > 0) store.set("payments", { kind: "package", clientPackageId: cp.id, clientId: cp.clientId, amount: paid, method, date: v.purchasedAt, note: "" }); setSell(null); }} />}
    </>
  );
}
