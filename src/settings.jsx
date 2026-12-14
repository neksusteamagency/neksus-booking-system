import { useState } from "react";
import { Field } from "./ui.jsx";
import { parseHm } from "./store.js";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const LABELS = { minNoticeHours: "Minimum notice", advanceDays: "Book up to", cancelHours: "Cancel up to", rescheduleHours: "Reschedule up to" };
const MODES = {
  off: "Off: normal appointments only",
  single: "Single-service packages (each package covers one service)",
  multi: "Multi-service packages (a package can cover several services)",
};

export default function Settings({ db, onSave, say }) {
  const [s, setS] = useState(() => structuredClone(db.settings));
  const [err, setErr] = useState("");
  const dirty = JSON.stringify(s) !== JSON.stringify(db.settings);
  const biz = (k, v) => setS((p) => ({ ...p, business: { ...p.business, [k]: v } }));
  const hr = (d, k, v) => setS((p) => ({ ...p, hours: { ...p.hours, [d]: { ...p.hours[d], [k]: v } } }));
  const pk = (k, v) => setS((p) => ({ ...p, packages: { ...p.packages, [k]: v } }));
  const set2 = (g, k, v) => setS((p) => ({ ...p, [g]: { ...p[g], [k]: v } }));

  const save = () => {
    if (!s.business.name.trim()) return setErr("Business name is required.");
    if (s.business.email && !/^\S+@\S+\.\S+$/.test(s.business.email)) return setErr("Enter a valid business email.");
    if (!ORDER.some((d) => s.hours[d].open)) return setErr("Keep at least one day open.");
    for (const d of ORDER) {
      const h = s.hours[d];
      if (h.open && (!h.from || !h.to || parseHm(h.from) >= parseHm(h.to))) return setErr(`${DAYS[d]}: closing time must be after opening time.`);
    }
    const days = Number(s.packages.expiryDays);
    if (!Number.isInteger(days) || days < 0) return setErr("Package validity must be 0 or a whole number of days.");
    const ss = { ...s.selfService }, rm = { ...s.reminders };
    for (const [k, min] of [["minNoticeHours", 0], ["advanceDays", 1], ["cancelHours", 0], ["rescheduleHours", 0]]) {
      const v = Number(ss[k]);
      if (!Number.isInteger(v) || v < min) return setErr(`"${LABELS[k]}" must be a whole number, at least ${min}.`);
      ss[k] = v;
    }
    const before = Number(rm.daysBefore);
    if (!Number.isInteger(before) || before < 0 || before > 14) return setErr("Reminder days must be between 0 and 14.");
    rm.daysBefore = before; rm.countryCode = String(rm.countryCode).replace(/\D/g, "");
    if (!rm.countryCode) return setErr("Enter the default country code, for example 961.");
    if (!rm.template.trim() || !rm.waitlistTemplate.trim()) return setErr("Message templates can't be empty.");
    const mo = Number(s.recurring.maxOccurrences);
    if (!Number.isInteger(mo) || mo < 2 || mo > 52) return setErr("Maximum repeats must be between 2 and 52.");
    onSave({ ...s, selfService: ss, reminders: rm, recurring: { maxOccurrences: mo }, housekeeping: { loadMonths: Number(s.housekeeping.loadMonths) }, slotStep: Number(s.slotStep), business: { ...s.business, name: s.business.name.trim() }, packages: { ...s.packages, expiryDays: days } });
    setErr("");
    say("Settings saved");
  };

  const N = (g, k, label, min = 0) => <Field label={label}><input type="number" min={min} value={s[g][k]} onChange={(e) => set2(g, k, e.target.value)} /></Field>;
  const C = (g, k, label) => <label className="check"><input type="checkbox" checked={!!s[g][k]} onChange={(e) => set2(g, k, e.target.checked)} /> {label}</label>;
  const download = (name, text, type) => { const url = URL.createObjectURL(new Blob([text], { type })); const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url); };
  const exportJson = () => download(`backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ exportedAt: new Date().toISOString(), settings: db.settings, services: db.services, staff: db.staff, clients: db.clients, appointments: db.appts, packageTypes: db.packageTypes, clientPackages: db.clientPackages, payments: db.payments, waitlist: db.waitlist || [] }, null, 2), "application/json");
  const exportClients = () => {
    const t = (v) => { const x = String(v ?? ""); return /^[=+\-@]/.test(x) ? `'${x}` : x; }; // block spreadsheet formula injection
    const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
    download("clients.csv", "\ufeff" + [["Name", "Phone", "Email"], ...db.clients.map((c) => [t(c.name), t(c.phone), t(c.email)])].map((r) => r.map(q).join(",")).join("\n"), "text/csv");
  };
  const pkgOn = s.packages.mode !== "off";
  return (
    <div className="settings">
      <article className="card">
        <div className="card-head"><h2>Business</h2></div>
        <div className="form">
          <Field label="Business name *"><input value={s.business.name} onChange={(e) => biz("name", e.target.value)} /></Field>
          <div className="two">
            <Field label="Phone"><input type="tel" value={s.business.phone} onChange={(e) => biz("phone", e.target.value)} /></Field>
            <Field label="Email"><input type="email" value={s.business.email} onChange={(e) => biz("email", e.target.value)} /></Field>
          </div>
          <Field label="Address"><input value={s.business.address} onChange={(e) => biz("address", e.target.value)} /></Field>
        </div>
      </article>

      <article className="card">
        <div className="card-head"><h2>Working hours</h2></div>
        <div className="form">
          {ORDER.map((d) => (
            <div key={d} className="hours-row">
              <strong>{DAYS[d]}</strong>
              <label className="check"><input type="checkbox" checked={s.hours[d].open} onChange={(e) => hr(d, "open", e.target.checked)} /> Open</label>
              <input type="time" aria-label={`${DAYS[d]} opens`} disabled={!s.hours[d].open} value={s.hours[d].from} onChange={(e) => hr(d, "from", e.target.value)} />
              <input type="time" aria-label={`${DAYS[d]} closes`} disabled={!s.hours[d].open} value={s.hours[d].to} onChange={(e) => hr(d, "to", e.target.value)} />
            </div>))}
          <Field label="Online booking time slots">
            <select value={s.slotStep} onChange={(e) => setS({ ...s, slotStep: Number(e.target.value) })}>
              <option value={15}>Every 15 minutes</option><option value={30}>Every 30 minutes</option><option value={60}>Every hour</option>
            </select>
          </Field>
          <p className="hint">Changing hours does not move existing appointments.</p>
        </div>
      </article>

      <article className="card">
        <div className="card-head"><h2>Packages</h2></div>
        <div className="form">
          <Field label="Package mode">
            <select value={s.packages.mode} onChange={(e) => pk("mode", e.target.value)}>{Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </Field>
          {pkgOn && (<>
            <label className="check"><input type="checkbox" checked={s.packages.allowPayPerVisit} onChange={(e) => pk("allowPayPerVisit", e.target.checked)} /> Also allow normal pay-per-visit bookings</label>
            <label className="check"><input type="checkbox" checked={s.packages.onlineSales} onChange={(e) => pk("onlineSales", e.target.checked)} /> Let customers request packages online (staff approve and collect payment)</label>
            <div className="two">
              <Field label="Package validity (days, 0 = no expiry)"><input type="number" min="0" step="1" value={s.packages.expiryDays} onChange={(e) => pk("expiryDays", e.target.value)} /></Field>
              <Field label="When a booking is cancelled or missed">
                <select value={s.packages.cancelRule} onChange={(e) => pk("cancelRule", e.target.value)}><option value="refund">Give the session back</option><option value="burn">Use up the session</option></select>
              </Field>
            </div>
          </>)}
          <p className="hint">Create and sell packages from the Packages page. Balances update automatically from appointment statuses.</p>
        </div>
      </article>

      <article className="card">
        <div className="card-head"><h2>Online booking rules</h2></div>
        <div className="form">
          <div className="two">{N("selfService", "minNoticeHours", "Minimum notice (hours)")}{N("selfService", "advanceDays", "Book up to (days ahead)", 1)}</div>
          <div className="two">{C("selfService", "allowCancel", "Customers can cancel")}{N("selfService", "cancelHours", "…up to (hours before)")}</div>
          <div className="two">{C("selfService", "allowReschedule", "Customers can reschedule")}{N("selfService", "rescheduleHours", "…up to (hours before)")}</div>
          <p className="hint">These are enforced by the database, not just on screen. A rescheduled booking goes back to "Awaiting reply" for you to confirm.</p>
        </div>
      </article>
      <article className="card">
        <div className="card-head"><h2>Reminders and messages</h2></div>
        <div className="form">
          <div className="two">{N("reminders", "countryCode", "Default country code (e.g. 961)")}{N("reminders", "daysBefore", "Remind this many days ahead")}</div>
          <Field label="Appointment reminder"><textarea rows="3" value={s.reminders.template} onChange={(e) => set2("reminders", "template", e.target.value)} /></Field>
          <Field label="Waitlist message"><textarea rows="3" value={s.reminders.waitlistTemplate} onChange={(e) => set2("reminders", "waitlistTemplate", e.target.value)} /></Field>
          <p className="hint">You can use {"{name}"}, {"{service}"}, {"{date}"}, {"{time}"}, {"{staff}"} and {"{business}"}. Messages open in WhatsApp for you to send. Nothing is sent automatically.</p>
        </div>
      </article>
      <article className="card">
        <div className="card-head"><h2>Waitlist and repeating appointments</h2></div>
        <div className="form">
          {C("waitlist", "enabled", "Let customers join a waitlist when a day is full")}
          {N("recurring", "maxOccurrences", "Maximum repeats in one series", 2)}
        </div>
      </article>
      <article className="card">
        <div className="card-head"><h2>Data and privacy</h2></div>
        <div className="form">
          <Field label="Appointments loaded in the app">
            <select value={s.housekeeping.loadMonths} onChange={(e) => set2("housekeeping", "loadMonths", e.target.value)}>{[[3, "Last 3 months"], [6, "Last 6 months"], [12, "Last 12 months"], [24, "Last 24 months"], [0, "Everything"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </Field>
          <div className="form-actions" style={{ justifyContent: "flex-start" }}><button className="btn-ghost" onClick={exportJson}>Export all data (JSON)</button><button className="btn-ghost" onClick={exportClients}>Export clients (CSV)</button></div>
          <p className="hint">Older appointments stay safely in the database. Reports and unpaid balances only cover the appointments loaded; package sessions are always counted. Exports include the loaded appointments. To erase a client's personal data, use "Erase data" on the Clients page. Turn on scheduled backups in the Firebase console for a full copy.</p>
        </div>
      </article>
      {err && <p className="error" role="alert">{err}</p>}
      <div className="form-actions">
        <button className="btn-ghost" disabled={!dirty} onClick={() => { setS(structuredClone(db.settings)); setErr(""); }}>Discard changes</button>
        <button className="btn-primary" disabled={!dirty} onClick={save}>Save settings</button>
      </div>
    </div>
  );
}
