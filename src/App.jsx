import { useEffect, useRef, useState } from "react";
import { iso, longDate, digits, phoneKey, dur, money, sessionsLeft } from "./store.js";
import { Crud, LinkModal } from "./ui.jsx";
import { Appointments, ApptForm, ProviderForm, Booking } from "./pages.jsx";
import { CalendarPage } from "./Views.jsx";
import Settings from "./settings.jsx";
import Packages from "./Packages.jsx";
import Payments from "./Payments.jsx";
import Reports from "./Reports.jsx";
import Team from "./Team.jsx";
import Waitlist, { waitingWithSlots } from "./Waitlist.jsx";
import ScheduleModal from "./Schedule.jsx";
import ClientProfile from "./ClientProfile.jsx";

const NAV = ["calendar", "appointments", "clients", "packages", "payments", "waitlist", "reports", "services", "staff", "settings", "team"];
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const read = () => window.location.hash.slice(1) || "calendar";

export default function App({ store, session = {} }) {
  const { db } = store;
  const [page, setPage] = useState(read());
  const [date, setDate] = useState(iso(new Date()));
  const [form, setForm] = useState(null);
  const [q, setQ] = useState("");
  const [linkFor, setLinkFor] = useState(null);
  const [sched, setSched] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [toast, setToast] = useState("");
  const timer = useRef();
  useEffect(() => { const f = () => setPage(read()); window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!store.error) return;
    setToast(store.error.m); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(""), 4500);
  }, [store.error]);
  useEffect(() => { if (store.ready && store.backfill && session.role !== "provider") store.backfill(); }, [store.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!store.ready) return <div className="loading">Loading…</div>;
  if (page === "book") return <Booking store={store} />;
  const isProv = session.role === "provider", isOwner = !session.role || session.role === "owner";
  const hidden = [...(db.settings.packages.mode === "off" ? ["packages"] : []), ...(isOwner ? [] : ["reports", "services", "staff", "settings"]), ...(isOwner && store.inviteMember ? [] : ["team"]), ...(isProv ? ["clients", "packages", "payments", "waitlist"] : []), ...(db.settings.waitlist?.enabled === false ? ["waitlist"] : [])];
  const open = (a) => { if (!isProv || a.id) setForm(a); }; // providers can open their bookings but not create new ones
  const vc = viewing ? db.clients.find((c) => c.id === viewing) : null;
  const badge = { appointments: db.appts.filter((a) => a.status === "pending").length, packages: (db.requests || []).filter((r) => r.status === "requested").length, waitlist: isProv ? 0 : waitingWithSlots(db).length };
  const nav = NAV.filter((n) => !hidden.includes(n));
  const cur = nav.includes(page) ? page : "calendar";
  const go = (p) => { window.location.hash = p; setViewing(null); };
  const say = (m) => { setToast(m); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(""), 2500); };
  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}#book`;
    try { await navigator.clipboard.writeText(url); say("Booking link copied"); } catch { window.prompt("Copy your booking link:", url); }
  };
  const count = (key, id) => db.appts.filter((a) => a[key] === id).length;
  const guard = (key, noun) => (it) => (count(key, it.id) ? `${it.name} has ${count(key, it.id)} appointment(s). Delete or reassign them first.` : "");
  const sub = cur === "calendar" ? `${longDate(date)} · ${db.appts.filter((a) => a.date === date && a.status !== "cancelled").length} appointments` : "Manage your business";

  return (
    <div className="shop">
      <aside className="side">
        <div className="brand"><span className="brand-mark">N</span><span className="brand-name">Neksus Booking</span></div>
        <nav>{nav.map((n) => <a key={n} tabIndex={0} className={n === cur ? "nav-item active" : "nav-item"} onClick={() => go(n)} onKeyDown={(e) => e.key === "Enter" && go(n)}>{cap(n)}{badge[n] > 0 && <span className="dot">{badge[n]}</span>}</a>)}</nav>
        <div className="me"><span className="avatar">{(session.email || "FD").slice(0, 2).toUpperCase()}</span><div><strong>{session.email || "Front desk"}</strong><small>{db.settings.business.name}</small>{session.signOut && <a className="signout" onClick={session.signOut}>Sign out</a>}</div></div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div><h1>{cap(cur)}</h1><p>{sub}</p></div>
          <div className="actions">
            <input className="search" placeholder="Search clients…" aria-label="Search" value={q} onChange={(e) => { setQ(e.target.value); if (e.target.value && !["appointments", "clients"].includes(cur)) go("appointments"); }} />
            {!isProv && <button className="btn-ghost" onClick={share}>Share booking link</button>}
            {!isProv && <button className="btn-primary" onClick={() => setForm({ date })} disabled={!db.staff.length || !db.services.length}>New appointment</button>}
            {session.signOut && <button className="btn-ghost" onClick={session.signOut}>Sign out</button>}
          </div>
        </header>

        {cur === "calendar" && <CalendarPage db={db} date={date} setDate={setDate} openForm={open} go={go} />}
        {cur === "appointments" && <Appointments db={db} store={store} q={q} openForm={open} canRemind={!isProv} />}
        {cur === "clients" && vc && <ClientProfile client={vc} db={db} store={store} openForm={open} onBack={() => setViewing(null)} />}
        {cur === "clients" && !vc && (
          <Crud title="Clients" noun="client" items={db.clients} q={q} onSave={(v) => store.set("clients", v)} onDelete={(id) => store.del("clients", id)}
            fields={[{ k: "name", label: "Name", req: true }, { k: "phone", label: "Phone", req: true, type: "tel" }, { k: "email", label: "Email", type: "email" }]}
            cols={[{ k: "name", label: "Name" }, { k: "phone", label: "Phone" }, { k: "email", label: "Email" }, { label: "Visits", render: (c) => count("clientId", c.id) }, ...(store.linkCustomer ? [{ label: "Account", render: (c) => (c.customerUid ? "Linked" : "—") }] : []), ...(db.settings.packages.mode !== "off" ? [{ label: "Sessions left", render: (c) => sessionsLeft(db, c.id) }] : [])]}
            validate={(v, cur0) => (digits(v.phone).length < 6 ? "Enter a valid phone number." : db.clients.some((c) => c.id !== cur0?.id && phoneKey(c.phone) === phoneKey(v.phone)) ? "A client with this phone number already exists." : "")}
            inUse={guard("clientId")} rowExtra={(c) => <><button className="btn-ghost small" onClick={() => setViewing(c.id)}>History</button>{store.linkCustomer && <><button className="btn-ghost small" onClick={() => setLinkFor(c)}>{c.customerUid ? "Unlink" : "Link account"}</button>{isOwner && <button className="btn-ghost small danger" onClick={() => window.confirm(`Erase all personal data for ${c.name}? Their name, phone, email and notes are removed. Appointments and payments stay as anonymous records.`) && store.eraseClient(c.id)}>Erase data</button>}</>}</>} />)}
        {cur === "services" && (
          <Crud title="Services" noun="service" items={db.services} q={q} onSave={(v) => store.set("services", v)} onDelete={(id) => store.del("services", id)}
            fields={[{ k: "name", label: "Name", req: true }, { k: "duration", label: "Duration (minutes)", req: true, type: "number", min: 5 }, { k: "price", label: "Price ($)", req: true, type: "number" }]}
            cols={[{ k: "name", label: "Service" }, { label: "Duration", render: (s) => dur(s.duration) }, { label: "Price", render: (s) => money(s.price) }]}
            inUse={guard("serviceId")} />)}
        {cur === "staff" && (
          <Crud title="Staff" noun="staff member" items={db.staff} q={q} onSave={(v) => store.set("staff", v)} onDelete={(id) => store.del("staff", id)}
            fields={[{ k: "name", label: "Name", req: true }, { k: "role", label: "Role" }]}
            cols={[{ k: "name", label: "Name" }, { k: "role", label: "Role" }, { label: "Appointments", render: (s) => count("staffId", s.id) }]}
            inUse={guard("staffId")} rowExtra={(s) => <button className="btn-ghost small" onClick={() => setSched(s)}>Schedule</button>} />)}
        {cur === "packages" && <Packages db={db} store={store} canManage={isOwner} />}
        {cur === "payments" && <Payments db={db} store={store} isOwner={isOwner} />}
        {cur === "reports" && <Reports db={db} />}
        {cur === "waitlist" && <Waitlist db={db} store={store} openForm={open} />}
        {cur === "team" && <Team db={db} store={store} session={session} />}
        {cur === "settings" && <Settings db={db} onSave={store.saveSettings} say={say} />}
      </main>
      {form && (isProv ? <ProviderForm db={db} store={store} appt={form} onClose={() => setForm(null)} /> : <ApptForm key={form.id || "new"} db={db} store={store} initial={form} say={say} onClose={() => setForm(null)} />)}
      {sched && <ScheduleModal db={db} staff={db.staff.find((s) => s.id === sched.id) || sched} onClose={() => setSched(null)} onSave={(v) => { store.set("staff", v); setSched(null); }} />}
      {linkFor && <LinkModal client={db.clients.find((c) => c.id === linkFor.id) || linkFor} db={db} onClose={() => setLinkFor(null)} onLink={(uid) => { store.linkCustomer(linkFor.id, uid); setLinkFor(null); }} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
