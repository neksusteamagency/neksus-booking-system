import { useEffect, useMemo, useState } from "react";
import { Modal, Field, Badge } from "./ui.jsx";
import { STATUS, iso, addDays, hm, parseHm, label, dur, money, digits, shortDate, longDate, findConflict, freeSlots, bounds, dayHours, pkgStats, pkgUsable, phoneKey, staffHours, staffOffers, waLink, fill, msgVars, phoneOf, uid } from "./store.js";

const ROW = 64;
const initials = (n) => n.replace("Dr. ", "").split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();

export function Calendar({ db, date, setDate, openForm, go }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(t); }, []);
  const today = iso(now), nowMin = now.getHours() * 60 + now.getMinutes();
  const day = db.appts.filter((a) => a.date === date && a.status !== "cancelled");
  const hrs = dayHours(db.settings, date);
  let [S, E] = bounds(db.settings);
  for (const a of day) { S = Math.min(S, Math.floor(a.start / 60)); E = Math.max(E, Math.ceil((a.start + a.len) / 60)); }
  const phase = (a) => {
    if (a.status === "done" || a.status === "noshow" || date < today || (date === today && a.start + a.len <= nowMin)) return "done";
    return date === today && a.start <= nowMin ? "now" : "next";
  };
  const svc = (id) => db.services.find((x) => x.id === id);
  const client = (id) => db.clients.find((x) => x.id === id);
  const revenue = day.filter((a) => phase(a) === "done" && a.status !== "noshow").reduce((s, a) => s + (svc(a.serviceId)?.price || 0), 0);
  const cap = db.staff.length * (hrs.open ? hrs.to - hrs.from : 0);
  const util = cap ? Math.round((day.reduce((s, a) => s + a.len, 0) / cap) * 100) : 0;
  const weekStart = addDays(date, -6);
  const noshows = db.appts.filter((a) => a.status === "noshow" && a.date >= weekStart && a.date <= date).length;
  const upcoming = day.filter((a) => phase(a) !== "done").sort((a, b) => a.start - b.start).slice(0, 5);
  const stats = [
    { label: "Appointments", value: day.length, note: `${day.filter((a) => phase(a) === "next").length} still to arrive` },
    { label: "Revenue", value: money(revenue), note: "From completed appointments" },
    { label: "Utilization", value: `${util}%`, note: `Across ${db.staff.length} staff member${db.staff.length === 1 ? "" : "s"}` },
    { label: "No-shows this week", value: noshows, note: "Last 7 days" },
  ];

  const laneClick = (e, staffId) => {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const start = Math.min(E * 60 - 15, S * 60 + Math.floor(((y / ROW) * 60) / 15) * 15);
    openForm({ date, staffId, start });
  };

  return (
    <>
      <section className="stats">{stats.map((s) => <article key={s.label} className="stat"><small>{s.label}</small><strong>{s.value}</strong><span>{s.note}</span></article>)}</section>
      <section className="row bk-row">
        <article className="card cal">
          <div className="card-head">
            <div className="date-nav">
              <button className="step" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>‹</button>
              <h2>{shortDate(date)}</h2>
              <button className="step" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}>›</button>
              <button className="btn-ghost small" onClick={() => setDate(today)} disabled={date === today}>Today</button>
              <input className="date-pick" type="date" value={date} aria-label="Pick a date" onChange={(e) => e.target.value && setDate(e.target.value)} />
            </div>
          </div>
          {!hrs.open && <p className="notice">Closed on this day, so no bookings can be made.</p>}
          {db.staff.length === 0 ? <p className="empty">Add a staff member to start booking.</p> : (
            <div className="cal-scroll"><div className="cal-grid">
              <div className="cal-head" style={{ gridTemplateColumns: `70px repeat(${db.staff.length}, 1fr)` }}>
                <div />
                {db.staff.map((s) => (
                  <div key={s.id} className="cal-staff"><span className="avatar sm">{initials(s.name)}</span><div><strong>{s.name}</strong><small>{s.role}</small></div></div>
                ))}
              </div>
              <div className="cal-body" style={{ height: (E - S) * ROW, gridTemplateColumns: `70px repeat(${db.staff.length}, 1fr)` }}>
                <div className="gutter">{Array.from({ length: E - S }, (_, i) => <span key={i} style={{ top: i * ROW }}>{label((S + i) * 60)}</span>)}</div>
                {db.staff.map((s) => (
                  <div key={s.id} className="lane" onClick={(e) => laneClick(e, s.id)}>
                    {Array.from({ length: E - S }, (_, i) => <i key={i} className="hline" style={{ top: i * ROW }} />)}
                    <Shade h={staffHours(db.settings, s, date)} S={S} E={E} />
                    {day.filter((a) => a.staffId === s.id).map((a) => (
                      <button key={a.id} className={`appt ${phase(a)}`} style={{ top: ((a.start - S * 60) / 60) * ROW + 2, height: (a.len / 60) * ROW - 4 }}
                        onClick={(e) => { e.stopPropagation(); openForm(a); }}>
                        <strong>{client(a.clientId)?.name || a.clientName || a.guest?.name || "Unknown client"}</strong><small>{svc(a.serviceId)?.name || "Service removed"}</small>
                      </button>))}
                  </div>))}
                {date === today && nowMin >= S * 60 && nowMin <= E * 60 && <div className="now" style={{ top: ((nowMin - S * 60) / 60) * ROW }}><span>{hm(nowMin)}</span></div>}
              </div>
            </div></div>)}
        </article>
        <article className="card">
          <div className="card-head"><h2>Coming up next</h2><a onClick={() => go("appointments")}>View all</a></div>
          {upcoming.length === 0 ? <p className="empty">Nothing else scheduled for this day.</p> : (
            <ul className="next">{upcoming.map((a) => (
              <li key={a.id} onClick={() => openForm(a)} className="clickable">
                <span className="time">{label(a.start)}</span>
                <div><strong>{client(a.clientId)?.name || a.clientName || a.guest?.name}</strong><small>{svc(a.serviceId)?.name} · {dur(a.len)}</small><small>with {db.staff.find((x) => x.id === a.staffId)?.name}</small><Badge status={a.status} /></div>
              </li>))}
            </ul>)}
        </article>
      </section>
    </>
  );
}

export function Appointments({ db, store, q, openForm, canRemind }) {
  const [status, setStatus] = useState("all");
  const now = new Date(), today = iso(now), nowMin = now.getHours() * 60 + now.getMinutes();
  const R = db.settings.reminders || {};
  const term = q.trim().toLowerCase();
  const key = (a) => a.date + String(a.start).padStart(4, "0");
  const upcoming = (a) => ["confirmed", "pending"].includes(a.status) && (a.date > today || (a.date === today && a.start > nowMin));
  const remind = (a, e) => { // manual WhatsApp reminder: opens WhatsApp with the message ready to send
    e.stopPropagation();
    window.open(waLink(phoneOf(db, a), fill(R.template || "", msgVars(db, a)), R.countryCode || "961"), "_blank", "noopener");
    store.patch(a.id, { reminderSentAt: Date.now() });
  };
  const nm = (a) => db.clients.find((c) => c.id === a.clientId)?.name || a.clientName || a.guest?.name || "—";
  const due = canRemind ? db.appts.filter((a) => upcoming(a) && a.date <= addDays(today, R.daysBefore ?? 1) && !a.reminderSentAt).sort((x, y) => key(x).localeCompare(key(y))) : [];
  const rows = db.appts
    .filter((a) => status === "all" || a.status === status)
    .map((a) => ({ a, c: db.clients.find((x) => x.id === a.clientId), s: db.services.find((x) => x.id === a.serviceId), t: db.staff.find((x) => x.id === a.staffId) }))
    .filter(({ a, c, s, t }) => !term || [c?.name, a.clientName || a.guest?.name, s?.name, t?.name].some((v) => v?.toLowerCase().includes(term)) || (digits(term) && digits(c?.phone).includes(digits(term))))
    .sort((x, y) => key(y.a).localeCompare(key(x.a)));
  return (
    <>
      {due.length > 0 && (
        <article className="card">
          <div className="card-head"><h2>Reminders to send · {due.length}</h2></div>
          <table><thead><tr><th>Client</th><th>When</th><th>Service</th><th /></tr></thead>
            <tbody>{due.map((a) => (
              <tr key={a.id} className="clickable" onClick={() => openForm(a)}><td className="id">{nm(a)}</td><td>{shortDate(a.date)} · {label(a.start)}</td><td>{db.services.find((s) => s.id === a.serviceId)?.name || "—"}</td>
                <td className="row-act"><button className="btn-primary small-btn" disabled={!phoneOf(db, a)} onClick={(e) => remind(a, e)}>WhatsApp</button></td></tr>))}
            </tbody></table>
          <p className="hint">Opens WhatsApp with the message ready. Edit the wording in Settings. Nothing is sent automatically.</p>
        </article>)}
      <article className="card">
        <div className="card-head">
          <h2>All appointments · {rows.length}</h2>
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
            <option value="all">All statuses</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        {rows.length === 0 ? <p className="empty">No appointments match.</p> : (
          <table>
            <thead><tr><th>When</th><th>Client</th><th>Service</th><th>Staff</th><th>Status</th>{canRemind && <th />}</tr></thead>
            <tbody>{rows.map(({ a, s, t }) => (
              <tr key={a.id} className="clickable" onClick={() => openForm(a)}>
                <td className="id">{shortDate(a.date)} · {label(a.start)}</td><td>{nm(a)}</td><td>{s?.name || "—"} · {dur(a.len)}{a.packageId ? " · Package" : ""}{a.recurId ? " · Repeats" : ""}</td><td>{t?.name || "—"}</td><td><Badge status={a.status} /></td>
                {canRemind && <td className="row-act">{upcoming(a) && <>{a.reminderSentAt && <small className="hint">Reminded ✓ </small>}<button className="btn-ghost small" disabled={!phoneOf(db, a)} onClick={(e) => remind(a, e)}>{a.reminderSentAt ? "Again" : "WhatsApp"}</button></>}</td>}
              </tr>))}
            </tbody>
          </table>)}
      </article>
    </>
  );
}

export function ApptForm({ db, store, initial, onClose, say }) {
  const [f, setF] = useState(() => {
    const d = { clientId: "", serviceId: db.services[0]?.id || "", staffId: db.staff[0]?.id || "", date: iso(new Date()), start: 9 * 60, len: db.services[0]?.duration || 60, status: "confirmed", notes: "", ...initial };
    if (d.guest && !d.clientId) { const m = db.clients.find((c) => phoneKey(c.phone) === phoneKey(d.guest.phone)); return { ...d, clientId: m ? m.id : "__new" }; } // online request: link or create the client
    return d;
  });
  const [nc, setNc] = useState({ name: initial.guest?.name || "", phone: initial.guest?.phone || "" });
  const [rep, setRep] = useState({ every: 0, count: 4, skip: true });
  const [err, setErr] = useState("");
  const up = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const P = db.settings.packages, pkgOn = P.mode !== "off", maxRep = db.settings.recurring?.maxOccurrences ?? 12;
  const usable = pkgOn && f.clientId && f.clientId !== "__new" ? db.clientPackages.filter((cp) => cp.clientId === f.clientId && pkgUsable(db, cp, f.serviceId, f.date, f.id)) : [];
  const key = usable.map((c) => c.id).join();
  useEffect(() => { // new bookings default to a usable package; stale choices are dropped
    setF((p) => {
      if (p.id) return p;
      if (p.packageId && !usable.some((c) => c.id === p.packageId)) return { ...p, packageId: "" };
      return !p.packageId && usable.length ? { ...p, packageId: usable[0].id } : p;
    });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickService = (id) => setF((p) => ({ ...p, serviceId: id, len: db.services.find((x) => x.id === id)?.duration || p.len }));
  const staffOpts = db.staff.filter((s) => staffOffers(s, f.serviceId) || s.id === f.staffId);

  const problem = (a) => {
    const st = db.staff.find((s) => s.id === a.staffId);
    if (!staffOffers(st, a.serviceId)) return `${st?.name || "This staff member"} doesn't offer this service.`;
    const h = staffHours(db.settings, st, a.date);
    if (!h.open) return "The business, or this staff member, is not working on this day.";
    if (a.start < h.from || a.start + a.len > h.to) return `Working hours that day are ${label(h.from)} to ${label(h.to)}.`;
    const clash = a.status !== "cancelled" && findConflict(db.appts, a);
    return clash ? `This overlaps ${db.clients.find((c) => c.id === clash.clientId)?.name || clash.clientName || "another booking"} at ${label(clash.start)}.` : "";
  };

  const save = () => {
    let clientId = f.clientId;
    if (clientId === "__new") { if (!nc.name.trim() || digits(nc.phone).length < 6) return setErr("Enter the new client's name and a valid phone number."); }
    else if (!clientId) return setErr("Choose a client.");
    if (!f.serviceId || !f.staffId) return setErr("Choose a service and a staff member.");
    if (!f.date) return setErr("Choose a date.");
    if (!(f.len >= 5)) return setErr("Duration must be at least 5 minutes.");
    if (pkgOn && f.status !== "cancelled") {
      if (f.packageId && !usable.some((cp) => cp.id === f.packageId)) return setErr("That package can't be used for this service or date.");
      if (!f.packageId && !P.allowPayPerVisit) return setErr("This business books with packages only. Sell this client a package first.");
    }
    const series = !f.id && rep.every > 0;
    const want = series ? Array.from({ length: Math.min(Math.max(2, Number(rep.count) || 2), maxRep) }, (_, i) => addDays(f.date, i * rep.every)) : [f.date];
    let ok = [];
    const issues = [];
    for (const d of want) { const p = problem({ ...f, date: d }); if (p) issues.push([d, p]); else ok.push(d); }
    if (!series && issues.length) return setErr(issues[0][1]);
    if (series && issues.length && !rep.skip) return setErr(`Not available: ${issues.slice(0, 3).map(([d, p]) => `${shortDate(d)} (${p})`).join("; ")}${issues.length > 3 ? "…" : ""}`);
    if (f.packageId) {
      const cp = db.clientPackages.find((c) => c.id === f.packageId);
      ok = ok.filter((d) => !cp?.expiresAt || cp.expiresAt >= d);
      const left = cp ? pkgStats(db, cp, f.id).left : 0;
      if (series && ok.length > left) { if (!rep.skip) return setErr(`This package only has ${left} sessions left.`); ok = ok.slice(0, left); }
    }
    if (!ok.length) return setErr("None of those dates are available.");
    if (clientId === "__new") {
      const dup = db.clients.find((c) => phoneKey(c.phone) === phoneKey(nc.phone));
      clientId = dup ? dup.id : store.set("clients", { name: nc.name.trim(), phone: nc.phone.trim(), email: f.guest?.email || "", ...(f.customerUid ? { customerUid: f.customerUid } : {}) }).id;
    }
    const linked = db.clients.find((c) => c.id === clientId);
    const base = {
      ...f, clientId, guest: undefined, lockId: undefined, waitId: undefined,
      reminderSentAt: initial.date === f.date && initial.start === f.start ? f.reminderSentAt : undefined, // a moved appointment needs a fresh reminder
      customerUid: linked?.customerUid || f.customerUid,
      clientName: linked?.name || nc.name.trim() || f.guest?.name || "", providerUid: db.staff.find((s) => s.id === f.staffId)?.uid ?? null,
    };
    const recurId = ok.length > 1 ? uid() : f.recurId;
    ok.forEach((d) => store.set("appts", { ...base, date: d, ...(recurId ? { recurId } : {}) }));
    if (f.waitId) { const w = (db.waitlist || []).find((x) => x.id === f.waitId); if (w) store.set("waitlist", { ...w, status: "booked" }); }
    if (series) say?.(`${ok.length} appointments created${issues.length ? `, ${issues.length} skipped` : ""}.`);
    onClose();
  };
  const remove = () => { if (window.confirm("Delete this appointment?")) { store.del("appts", f.id); onClose(); } };
  const removeSeries = () => {
    if (!window.confirm("Delete this appointment and all later ones in the series?")) return;
    db.appts.filter((a) => a.recurId === f.recurId && a.date >= f.date).forEach((a) => store.del("appts", a.id));
    onClose();
  };

  return (
    <Modal title={f.id ? "Edit appointment" : "New appointment"} onClose={onClose}>
      <div className="form">
        <Field label="Client *">
          <select value={f.clientId} onChange={(e) => up("clientId", e.target.value)}>
            <option value="">Select a client…</option><option value="__new">+ New client</option>
            {[...db.clients].sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        {f.clientId === "__new" && (
          <div className="two"><Field label="Name *"><input value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} /></Field><Field label="Phone *"><input type="tel" value={nc.phone} onChange={(e) => setNc({ ...nc, phone: e.target.value })} /></Field></div>)}
        <div className="two">
          <Field label="Service *"><select value={f.serviceId} onChange={(e) => pickService(e.target.value)}>{db.services.map((s) => <option key={s.id} value={s.id}>{s.name} · {dur(s.duration)} · {money(s.price)}</option>)}</select></Field>
          <Field label="Staff *"><select value={f.staffId} onChange={(e) => up("staffId", e.target.value)}>{staffOpts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        </div>
        <div className="three">
          <Field label="Date *"><input type="date" value={f.date} onChange={(e) => up("date", e.target.value)} /></Field>
          <Field label="Time *"><input type="time" step="900" value={hm(f.start)} onChange={(e) => e.target.value && up("start", parseHm(e.target.value))} /></Field>
          <Field label="Minutes *"><input type="number" min="5" step="5" value={f.len} onChange={(e) => up("len", Number(e.target.value))} /></Field>
        </div>
        {!f.id && (
          <div className="two">
            <Field label="Repeat"><select value={rep.every} onChange={(e) => setRep({ ...rep, every: Number(e.target.value) })}><option value={0}>Does not repeat</option><option value={7}>Every week</option><option value={14}>Every 2 weeks</option><option value={28}>Every 4 weeks</option></select></Field>
            {rep.every > 0 && <Field label={`Occurrences (max ${maxRep})`}><input type="number" min="2" max={maxRep} value={rep.count} onChange={(e) => setRep({ ...rep, count: e.target.value })} /></Field>}
          </div>)}
        {!f.id && rep.every > 0 && <label className="check"><input type="checkbox" checked={rep.skip} onChange={(e) => setRep({ ...rep, skip: e.target.checked })} /> Skip dates that aren't available</label>}
        {pkgOn && f.clientId !== "__new" && (usable.length > 0 || !P.allowPayPerVisit) && (
          <Field label="Payment">
            <select value={f.packageId || ""} onChange={(e) => up("packageId", e.target.value)}>
              {P.allowPayPerVisit && <option value="">Pay per visit</option>}
              {!P.allowPayPerVisit && !f.packageId && <option value="">No package available</option>}
              {usable.map((cp) => <option key={cp.id} value={cp.id}>{cp.name} · {pkgStats(db, cp, f.id).left} left</option>)}
            </select>
          </Field>)}
        <Field label="Status"><select value={f.status} onChange={(e) => up("status", e.target.value)}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Notes"><textarea rows="2" value={f.notes || ""} onChange={(e) => up("notes", e.target.value)} /></Field>
        {err && <p className="error" role="alert">{err}</p>}
        <div className="form-actions">
          {f.id && <button className="btn-ghost danger left" onClick={remove}>Delete</button>}
          {f.id && f.recurId && <button className="btn-ghost danger" onClick={removeSeries}>Delete series</button>}
          <button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save}>Save</button>
        </div>
      </div>
    </Modal>
  );
}

export function Booking({ store, customer }) {
  const { db } = store, today = iso(new Date());
  const P = db.settings.packages;
  const [svc, setSvc] = useState(db.services[0]?.id || "");
  const [staffId, setStaffId] = useState("any");
  const [date, setDate] = useState(today);
  const [slot, setSlot] = useState(null);
  const [c, setC] = useState({ name: customer?.name || "", phone: customer?.phone || "", email: customer?.email || "" });
  const [pkgId, setPkgId] = useState(null);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [wl, setWl] = useState("");
  const joinWait = async () => {
    if (!c.name.trim() || digits(c.phone).length < 6) return setWl("Enter your name and phone number below first, then tap the button again.");
    setBusy(true);
    try { await store.joinWaitlist({ serviceId: svc, staffId, date, name: c.name.trim(), phone: c.phone.trim(), email: c.email.trim(), note: "" }); setWl("You're on the waitlist. We'll contact you if a spot opens."); }
    catch { setWl("Sorry, we couldn't add you to the waitlist. Please try again."); }
    setBusy(false);
  };
  const service = db.services.find((x) => x.id === svc);
  const mdb = { ...db, appts: db.mine || [] };
  const usable = customer && P.mode !== "off" ? (db.myPackages || []).filter((cp) => pkgUsable(mdb, cp, svc, date)) : [];
  const chosen = pkgId === null ? usable[0]?.id || "" : usable.some((x) => x.id === pkgId) ? pkgId : "";
  const pkgOnly = P.mode !== "off" && !P.allowPayPerVisit;
  const blocked = !service || db.staff.length === 0 || (pkgOnly && !(customer && (db.myPackages || []).length));
  const slots = useMemo(() => {
    if (!service) return [];
    const out = new Map();
    for (const s of (staffId === "any" ? db.staff : db.staff.filter((x) => x.id === staffId)).filter((x) => staffOffers(x, svc)))
      for (const t of freeSlots(db.appts, s, date, service.duration, db.settings)) if (!out.has(t)) out.set(t, s.id);
    return [...out].sort((a, b) => a[0] - b[0]);
  }, [db.appts, db.staff, db.settings, service, staffId, date]);
  const reset = (fn) => (v) => { fn(v); setSlot(null); setErr(""); setWl(""); };

  const confirm = async () => {
    if (!slot) return setErr("Please choose a time.");
    if (!c.name.trim()) return setErr("Please enter your name.");
    if (digits(c.phone).length < 6) return setErr("Please enter a valid phone number.");
    if (c.email && !/^\S+@\S+\.\S+$/.test(c.email)) return setErr("Please enter a valid email address.");
    if (pkgOnly && !chosen) return setErr("Please choose a package to book with.");
    setBusy(true);
    try {
      await store.book({ serviceId: svc, staffId: slot[1], date, start: slot[0], len: service.duration, status: "pending", notes: "Booked online", ...(customer ? { customerUid: customer.uid } : {}), ...(chosen ? { packageId: chosen } : {}) },
        { name: c.name.trim(), phone: c.phone.trim(), email: c.email.trim() });
      setDone({ when: `${longDate(date)} · ${label(slot[0])}`, with: db.staff.find((x) => x.id === slot[1])?.name, name: service.name });
    } catch { setSlot(null); setErr("Sorry, that time is no longer available. Please pick another."); }
    setBusy(false);
  };

  return (
    <div className="book-wrap">
      <div className="book">
        <div className="brand"><span className="brand-mark">{db.settings.business.name[0]?.toUpperCase() || "N"}</span><span className="brand-name dark">{db.settings.business.name}</span></div>
        {done ? (
          <div className="done"><h1>Request received</h1><p>{done.name} with {done.with}<br />{done.when}</p><small>We'll confirm your appointment shortly.</small>
            <button className="btn-primary" onClick={() => { setDone(null); setSlot(null); setPkgId(null); }}>Book another</button></div>
        ) : (
          <>
            <h1>Book an appointment</h1>
            {store.customerPortal && !customer && <p className="hint">Have an account? <a href="#account">Sign in</a> to use your packages and manage your bookings.</p>}
            {blocked ? <p className="empty">Online booking isn't available right now. Please contact us{db.settings.business.phone ? ` on ${db.settings.business.phone}` : ""}.</p> : (
              <div className="form">
                <div className="two">
                  <Field label="Service"><select value={svc} onChange={(e) => { reset(setSvc)(e.target.value); setStaffId("any"); }}>{db.services.map((s) => <option key={s.id} value={s.id}>{s.name} · {dur(s.duration)} · {money(s.price)}</option>)}</select></Field>
                  <Field label="With"><select value={staffId} onChange={(e) => reset(setStaffId)(e.target.value)}><option value="any">Anyone available</option>{db.staff.filter((s) => staffOffers(s, svc)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
                </div>
                <Field label="Date"><input type="date" min={today} value={date} onChange={(e) => e.target.value && reset(setDate)(e.target.value)} /></Field>
                {customer && (usable.length > 0 || pkgOnly) && (
                  <Field label="Payment"><select value={chosen} onChange={(e) => setPkgId(e.target.value)}>
                    {!pkgOnly && <option value="">Pay per visit</option>}{pkgOnly && !chosen && <option value="">No package available for this service</option>}
                    {usable.map((cp) => <option key={cp.id} value={cp.id}>{cp.name} · {pkgStats(mdb, cp).left} left</option>)}
                  </select></Field>)}
                <div className="slots" role="group" aria-label="Available times">
                  {slots.length === 0 ? <div><p className="empty">No times available on this date.</p>{store.joinWaitlist && db.settings.waitlist?.enabled !== false && <button className="btn-ghost" disabled={busy} onClick={joinWait}>Join the waitlist for this date</button>}{wl && <p className="notice" role="status">{wl}</p>}</div> : slots.map(([t, sid]) => (
                    <button key={t} className={slot && slot[0] === t ? "slot on" : "slot"} onClick={() => { setSlot([t, sid]); setErr(""); }}>{label(t)}</button>))}
                </div>
                <div className="two"><Field label="Full name *"><input value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} /></Field><Field label="Phone *"><input type="tel" value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} /></Field></div>
                <Field label="Email"><input type="email" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} /></Field>
                {err && <p className="error" role="alert">{err}</p>}
                <button className="btn-primary wide" disabled={busy} onClick={confirm}>Request appointment</button>
              </div>)}
          </>)}
      </div>
    </div>
  );
}

// Providers see only their own bookings and may only update status and notes.
export function ProviderForm({ db, store, appt, onClose }) {
  const [status, setStatus] = useState(appt.status);
  const [notes, setNotes] = useState(appt.notes || "");
  const svc = db.services.find((s) => s.id === appt.serviceId);
  const options = [...new Set([appt.status, "confirmed", "done", "noshow"])];
  const save = () => { store.patch(appt.id, { status, notes: notes.trim() }); onClose(); };
  return (
    <Modal title="Appointment" onClose={onClose}>
      <div className="form">
        <p><strong>{appt.clientName || appt.guest?.name || "Client"}</strong><br /><small className="hint">{svc?.name || "Service"} · {shortDate(appt.date)} · {label(appt.start)} · {dur(appt.len)}</small></p>
        <Field label="Status"><select value={status} onChange={(e) => setStatus(e.target.value)}>{options.map((k) => <option key={k} value={k} disabled={k === "pending" || k === "cancelled"}>{STATUS[k]}</option>)}</select></Field>
        <Field label="Notes"><textarea rows="3" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div className="form-actions"><button className="btn-ghost" onClick={onClose}>Close</button><button className="btn-primary" onClick={save}>Save</button></div>
      </div>
    </Modal>
  );
}

function Shade({ h, S, E }) {
  if (!h.open) return <i className="shade" style={{ top: 0, height: (E - S) * ROW }} />;
  return (<>
    {h.from > S * 60 && <i className="shade" style={{ top: 0, height: ((h.from - S * 60) / 60) * ROW }} />}
    {h.to < E * 60 && <i className="shade" style={{ top: ((h.to - S * 60) / 60) * ROW, height: ((E * 60 - h.to) / 60) * ROW }} />}
  </>);
}
