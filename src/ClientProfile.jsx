import { useState } from "react";
import { Badge, Field } from "./ui.jsx";
import { SellForm } from "./Packages.jsx";
import { iso, shortDate, label, dur, money, pkgStats, paidFor, outstanding, payLabel, waLink, METHODS } from "./store.js";

// Everything about one client in one place: appointments, packages, payments, balance and notes.
export default function ClientProfile({ client, db, store, openForm, onBack }) {
  const today = iso(new Date());
  const R = db.settings.reminders || {};
  const [notes, setNotes] = useState(client.notes || "");
  const [saved, setSaved] = useState(false);
  const [sell, setSell] = useState(false);
  const key = (a) => a.date + String(a.start).padStart(4, "0");
  const appts = db.appts.filter((a) => a.clientId === client.id).sort((a, b) => key(b).localeCompare(key(a)));
  const pkgs = db.clientPackages.filter((p) => p.clientId === client.id);
  const pays = db.payments.filter((p) => p.clientId === client.id).sort((a, b) => b.date.localeCompare(a.date));
  const owed = outstanding(db).filter((o) => o.clientId === client.id).reduce((n, o) => n + o.due, 0);
  const done = appts.filter((a) => a.status === "done");
  const last = done.find((a) => a.date <= today);
  const next = [...appts].reverse().find((a) => ["confirmed", "pending"].includes(a.status) && a.date >= today);
  const svc = (a) => db.services.find((s) => s.id === a.serviceId)?.name || "—";
  const staff = (a) => db.staff.find((s) => s.id === a.staffId)?.name || "—";
  const months = db.settings.housekeeping?.loadMonths;
  const stats = [
    ["Total spent", money(pays.reduce((n, p) => n + p.amount, 0)), `${pays.length} payment${pays.length === 1 ? "" : "s"}`],
    ["Completed visits", done.length, last ? `Last: ${shortDate(last.date)}` : "No visits yet"],
    ["No-shows", appts.filter((a) => a.status === "noshow").length, `${appts.filter((a) => a.status === "cancelled").length} cancelled`],
    ["Balance owed", money(owed), next ? `Next: ${shortDate(next.date)} · ${label(next.start)}` : "Nothing booked"],
  ];
  const saveNotes = () => { store.set("clients", { ...client, notes: notes.trim() }); setSaved(true); };

  return (
    <>
      <article className="card">
        <div className="profile-head">
          <div>
            <h2>{client.name}</h2>
            <p>{client.phone}{client.email && ` · ${client.email}`}</p>
            {client.customerUid && <small className="hint">Linked to an online account</small>}
          </div>
          <div className="profile-actions">
            <button className="btn-ghost" onClick={onBack}>← All clients</button>
            {client.phone && <a className="btn-ghost" href={waLink(client.phone, "", R.countryCode || "961")} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
            {db.settings.packages.mode !== "off" && <button className="btn-ghost" disabled={!db.packageTypes.length} onClick={() => setSell(true)}>Sell package</button>}
            <button className="btn-primary" disabled={!db.staff.length || !db.services.length} onClick={() => openForm({ clientId: client.id })}>Book appointment</button>
          </div>
        </div>
      </article>

      <section className="stats">{stats.map(([l, v, n]) => <article key={l} className="stat"><small>{l}</small><strong>{v}</strong><span>{n}</span></article>)}</section>

      <article className="card">
        <div className="card-head"><h2>Appointments · {appts.length}</h2></div>
        {appts.length === 0 ? <p className="empty">No appointments yet.</p> : (
          <table><thead><tr><th>When</th><th>Service</th><th>Staff</th><th>Status</th></tr></thead>
            <tbody>{appts.map((a) => (
              <tr key={a.id} className="clickable" onClick={() => openForm(a)}>
                <td className="id">{shortDate(a.date)} · {label(a.start)}</td><td>{svc(a)} · {dur(a.len)}{a.packageId ? " · Package" : ""}</td><td>{staff(a)}</td><td><Badge status={a.status} /></td>
              </tr>))}
            </tbody></table>)}
        {months > 0 && <p className="hint">Showing the last {months} months, plus any appointment that used a package. Change this in Settings.</p>}
      </article>

      <div className="pair">
        <article className="card">
          <div className="card-head"><h2>Packages · {pkgs.length}</h2></div>
          {pkgs.length === 0 ? <p className="empty">No packages.</p> : (
            <table><thead><tr><th>Package</th><th>Left</th><th>Expires</th><th>Balance</th></tr></thead>
              <tbody>{pkgs.map((p) => (
                <tr key={p.id}><td className="id">{p.name}</td><td>{Math.max(0, pkgStats(db, p).left)} / {p.total}</td><td>{p.expiresAt ? shortDate(p.expiresAt) : "Never"}</td><td>{money(Math.max(0, p.price - paidFor(db, "clientPackageId", p.id)))}</td></tr>))}
              </tbody></table>)}
        </article>
        <article className="card">
          <div className="card-head"><h2>Payments · {pays.length}</h2></div>
          {pays.length === 0 ? <p className="empty">No payments recorded.</p> : (
            <table><thead><tr><th>Date</th><th>For</th><th>Method</th><th>Amount</th></tr></thead>
              <tbody>{pays.map((p) => <tr key={p.id}><td className="id">{shortDate(p.date)}</td><td>{payLabel(db, p)}</td><td>{METHODS[p.method] || p.method}</td><td className={p.amount < 0 ? "neg" : ""}>{money(p.amount)}</td></tr>)}</tbody></table>)}
        </article>
      </div>

      <article className="card">
        <div className="card-head"><h2>Notes</h2></div>
        <div className="form">
          <Field label="Private notes about this client"><textarea rows="3" value={notes} onChange={(e) => { setNotes(e.target.value); setSaved(false); }} /></Field>
          <div className="form-actions">{saved && <small className="hint">Saved</small>}<button className="btn-primary" disabled={notes.trim() === (client.notes || "")} onClick={saveNotes}>Save notes</button></div>
        </div>
      </article>

      {sell && (
        <SellForm db={db} expiryDays={db.settings.packages.expiryDays} init={{ clientId: client.id }} onClose={() => setSell(false)}
          onSave={(v, paid, method) => {
            const cp = store.set("clientPackages", v);
            if (paid > 0) store.set("payments", { kind: "package", clientPackageId: cp.id, clientId: cp.clientId, amount: paid, method, date: v.purchasedAt, note: "" });
            setSell(false);
          }} />)}
    </>
  );
}
