import { useState } from "react";
import { signOut, signInWithEmailAndPassword, createUserWithEmailAndPassword } from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
import { auth, fs } from "./cloud.js";
import { BUSINESS_ID } from "./config.js";
import { MSG } from "./Login.jsx";
import { Field, Badge, Modal } from "./ui.jsx";
import { Booking } from "./pages.jsx";
import { iso, label, shortDate, dur, money, digits, pkgStats, freeSlots, startMs } from "./store.js";

export function CustomerAuth({ name }) {
  const [up, setUp] = useState(false);
  const [f, setF] = useState({ name: "", phone: "", email: "", pw: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF({ ...f, [k]: v });
  const submit = async () => {
    setErr("");
    if (!/^\S+@\S+\.\S+$/.test(f.email)) return setErr("Enter a valid email address.");
    if (!f.pw) return setErr("Enter your password.");
    if (up) {
      if (!f.name.trim()) return setErr("Enter your name.");
      if (digits(f.phone).length < 6) return setErr("Enter a valid phone number.");
      if (f.pw.length < 8) return setErr("Use a password with at least 8 characters.");
    }
    setBusy(true);
    try {
      if (!up) await signInWithEmailAndPassword(auth, f.email.trim(), f.pw);
      else {
        const { user } = await createUserWithEmailAndPassword(auth, f.email.trim(), f.pw);
        await setDoc(doc(fs, "businesses", BUSINESS_ID, "customers", user.uid), { name: f.name.trim(), phone: f.phone.trim(), email: f.email.trim() });
      }
    } catch (e) { setErr(MSG[e.code] || "Something went wrong. Please try again."); }
    setBusy(false);
  };
  return (
    <div className="book-wrap"><div className="book" onKeyDown={(e) => e.key === "Enter" && !busy && submit()}>
      <div className="brand"><span className="brand-mark">{name[0]?.toUpperCase() || "N"}</span><span className="brand-name dark">{name}</span></div>
      <h1>{up ? "Create your account" : "Sign in"}</h1>
      <div className="form">
        {up && <div className="two"><Field label="Full name *"><input value={f.name} onChange={(e) => set("name", e.target.value)} /></Field><Field label="Phone *"><input type="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} /></Field></div>}
        <Field label="Email *"><input type="email" autoComplete="username" value={f.email} onChange={(e) => set("email", e.target.value)} /></Field>
        <Field label="Password *"><input type="password" autoComplete={up ? "new-password" : "current-password"} value={f.pw} onChange={(e) => set("pw", e.target.value)} /></Field>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn-primary wide" disabled={busy} onClick={submit}>{up ? "Create account" : "Sign in"}</button>
        <p className="hint"><a onClick={() => { setUp(!up); setErr(""); }}>{up ? "Already have an account? Sign in" : "New here? Create an account"}</a> · <a href="#book">Book as a guest</a></p>
      </div>
    </div></div>
  );
}

export function Portal({ user, store }) {
  const { db } = store;
  const P = db.settings.packages, ss = db.settings.selfService || {};
  const hrsLeft = (a) => (startMs(a.date, a.start) - Date.now()) / 36e5;
  const [tab, setTab] = useState("book");
  const [msg, setMsg] = useState("");
  const [resched, setResched] = useState(null);
  const [pf, setPf] = useState({ name: db.profile?.name || "", phone: db.profile?.phone || "" });
  const profile = { uid: user.uid, name: db.profile?.name || "", phone: db.profile?.phone || "", email: user.email };
  const mdb = { ...db, appts: db.mine };
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes(), today = iso(new Date());
  const rows = [...db.mine].sort((a, b) => (b.date + String(b.start).padStart(4, "0")).localeCompare(a.date + String(a.start).padStart(4, "0")));
  const tabs = [["book", "Book"], ["appointments", "My appointments"], ...(P.mode !== "off" ? [["packages", "Packages"]] : []), ["profile", "Profile"]];
  const sname = (id) => db.staff.find((s) => s.id === id)?.name || "—";
  const vname = (id) => db.services.find((s) => s.id === id)?.name || "—";
  const cancel = (a) => window.confirm("Cancel this appointment?") && store.cancelMine(a);
  const request = (t) => {
    if (digits(profile.phone).length < 6) return window.alert("Please add your phone number in Profile first, so we can reach you.");
    store.requestPackage(t, { name: profile.name, phone: profile.phone, email: user.email }); setMsg("Request sent. We'll contact you to confirm and collect payment.");
  };
  const saveProfile = () => {
    if (!pf.name.trim()) return setMsg("Please enter your name.");
    if (digits(pf.phone).length < 6) return setMsg("Please enter a valid phone number.");
    store.saveProfile({ name: pf.name.trim(), phone: pf.phone.trim(), email: user.email }); setMsg("Profile saved.");
  };

  return (
    <div className="portal">
      <header className="portal-head">
        <div className="brand"><span className="brand-mark">{db.settings.business.name[0]?.toUpperCase() || "N"}</span><span className="brand-name dark">{db.settings.business.name}</span></div>
        <button className="btn-ghost" onClick={() => signOut(auth)}>Sign out</button>
      </header>
      <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={k === tab ? "active" : ""} onClick={() => { setTab(k); setMsg(""); }}>{l}</button>)}</div>
      {!db.profile && tab !== "profile" && <p className="notice">Please complete your profile so we can reach you. <a onClick={() => setTab("profile")}>Open profile</a></p>}
      {msg && <p className="notice" role="status">{msg}</p>}

      {tab === "book" && <div className="embed"><Booking store={store} customer={profile} /></div>}

      {tab === "appointments" && (
        <article className="card"><div className="card-head"><h2>My appointments · {rows.length}</h2><small className="hint">{ss.allowCancel !== false ? `Cancel up to ${ss.cancelHours ?? 24}h before. ` : ""}{ss.allowReschedule !== false ? `Reschedule up to ${ss.rescheduleHours ?? 24}h before.` : ""}</small></div>
          {rows.length === 0 ? <p className="empty">You have no appointments yet.</p> : (
            <table><thead><tr><th>When</th><th>Service</th><th>With</th><th>Status</th><th /></tr></thead>
              <tbody>{rows.map((a) => (
                <tr key={a.id}><td className="id">{shortDate(a.date)} · {label(a.start)}</td><td>{vname(a.serviceId)} · {dur(a.len)}{a.packageId ? " · Package" : ""}</td><td>{sname(a.staffId)}</td><td><Badge status={a.status} /></td>
                  <td className="row-act">{["pending", "confirmed"].includes(a.status) && <>
                    {ss.allowReschedule !== false && hrsLeft(a) >= (ss.rescheduleHours ?? 24) && <button className="btn-ghost small" onClick={() => setResched(a)}>Reschedule</button>}
                    {ss.allowCancel !== false && hrsLeft(a) >= (ss.cancelHours ?? 24) && <button className="btn-ghost small danger" onClick={() => cancel(a)}>Cancel</button>}
                  </>}</td></tr>))}
              </tbody></table>)}
        </article>)}

      {tab === "packages" && (<>
        <article className="card"><div className="card-head"><h2>My packages</h2></div>
          {db.myPackages.length === 0 ? <p className="empty">You don't have a package yet.</p> : (
            <table><thead><tr><th>Package</th><th>Sessions left</th><th>Expires</th></tr></thead>
              <tbody>{db.myPackages.map((cp) => <tr key={cp.id}><td className="id">{cp.name}</td><td>{Math.max(0, pkgStats(mdb, cp).left)} / {cp.total}</td><td>{cp.expiresAt ? shortDate(cp.expiresAt) : "Never"}</td></tr>)}</tbody></table>)}
        </article>
        {P.onlineSales && (
          <article className="card"><div className="card-head"><h2>Available packages</h2></div>
            {db.packageTypes.length === 0 ? <p className="empty">No packages are available right now.</p> : (
              <table><thead><tr><th>Package</th><th>Sessions</th><th>Price</th><th /></tr></thead>
                <tbody>{db.packageTypes.map((t) => {
                  const asked = db.myRequests.some((r) => r.typeId === t.id && r.status === "requested");
                  return <tr key={t.id}><td className="id">{t.name}<small className="hint"> · {t.serviceIds.map(vname).join(", ")}</small></td><td>{t.sessions}</td><td>{money(t.price)}</td>
                    <td className="row-act"><button className="btn-primary small-btn" disabled={asked} onClick={() => request(t)}>{asked ? "Requested" : "Request"}</button></td></tr>;
                })}</tbody></table>)}
            <p className="hint">Requests are confirmed by our team, who will also collect payment.</p>
          </article>)}
      </>)}

      {resched && <RescheduleModal db={db} store={store} a={resched} onClose={() => setResched(null)} done={() => { setResched(null); setMsg("Reschedule requested. We'll confirm your new time shortly."); }} />}
      {tab === "profile" && (
        <article className="card"><div className="card-head"><h2>My profile</h2></div>
          <div className="form">
            <Field label="Full name *"><input value={pf.name} onChange={(e) => setPf({ ...pf, name: e.target.value })} /></Field>
            <Field label="Phone *"><input type="tel" value={pf.phone} onChange={(e) => setPf({ ...pf, phone: e.target.value })} /></Field>
            <Field label="Email"><input value={user.email} disabled /></Field>
            <div className="form-actions"><button className="btn-primary" onClick={saveProfile}>Save profile</button></div>
          </div>
        </article>)}
    </div>
  );
}

function RescheduleModal({ db, store, a, onClose, done }) {
  const today = iso(new Date());
  const [date, setDate] = useState(a.date >= today ? a.date : today);
  const [slot, setSlot] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const staff = db.staff.find((s) => s.id === a.staffId);
  const own = new Set(); // this booking's own time must not block its new time
  for (let t = Math.floor(a.start / 15) * 15; t < a.start + a.len; t += 15) own.add(`${a.staffId}_${a.date}_${t}`);
  const slots = staff ? freeSlots(db.appts.filter((x) => !own.has(x.id)), staff, date, a.len, db.settings) : [];
  const go = async () => {
    if (slot === null) return setErr("Please choose a time.");
    setBusy(true);
    try { await store.rescheduleMine(a, date, slot); done(); }
    catch { setSlot(null); setErr("Sorry, that time is no longer available, or rescheduling isn't allowed any more. Please pick another."); setBusy(false); }
  };
  return (
    <Modal title="Reschedule" onClose={onClose}>
      <div className="form">
        <Field label="New date"><input type="date" min={today} value={date} onChange={(e) => { if (e.target.value) { setDate(e.target.value); setSlot(null); setErr(""); } }} /></Field>
        <div className="slots">{slots.length === 0 ? <p className="empty">No times available on this date.</p> : slots.map((t) => <button key={t} className={slot === t ? "slot on" : "slot"} onClick={() => { setSlot(t); setErr(""); }}>{label(t)}</button>)}</div>
        {err && <p className="error" role="alert">{err}</p>}
        <div className="form-actions"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy} onClick={go}>Request new time</button></div>
      </div>
    </Modal>
  );
}
