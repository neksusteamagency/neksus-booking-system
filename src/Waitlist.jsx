import { iso, shortDate, longDate, label, freeSlots, staffOffers, waLink, fill } from "./store.js";

const pool = (db, w) => (w.staffId === "any" ? db.staff : db.staff.filter((s) => s.id === w.staffId)).filter((s) => staffOffers(s, w.serviceId));
export const slotsFor = (db, w) => {
  const svc = db.services.find((s) => s.id === w.serviceId);
  if (!svc) return [];
  const all = new Set();
  for (const s of pool(db, w)) for (const t of freeSlots(db.appts, s, w.date, svc.duration, db.settings)) all.add(t);
  return [...all].sort((a, b) => a - b);
};
export const waitingWithSlots = (db) => (db.waitlist || []).filter((w) => w.status === "waiting" && w.date >= iso(new Date()) && slotsFor(db, w).length);

export default function Waitlist({ db, store, openForm }) {
  const R = db.settings.reminders || {};
  const list = [...(db.waitlist || [])].filter((w) => w.status !== "removed").sort((a, b) => a.date.localeCompare(b.date));
  const svcOf = (w) => db.services.find((s) => s.id === w.serviceId);
  const notify = (w, slots) => {
    const text = fill(R.waitlistTemplate || "", { name: w.name, service: svcOf(w)?.name || "", date: longDate(w.date), time: label(slots[0]), business: db.settings.business.name });
    window.open(waLink(w.phone, text, R.countryCode || "961"), "_blank", "noopener");
    store.set("waitlist", { ...w, status: "notified" });
  };
  const book = (w, slots) => {
    const svc = svcOf(w);
    const st = pool(db, w).find((s) => freeSlots(db.appts, s, w.date, svc.duration, db.settings).includes(slots[0]));
    openForm({ date: w.date, serviceId: w.serviceId, start: slots[0], len: svc.duration, guest: { name: w.name, phone: w.phone, email: w.email }, notes: "From waitlist", waitId: w.id, ...(st ? { staffId: st.id } : {}) });
  };
  return (
    <article className="card">
      <div className="card-head"><h2>Waitlist · {list.length}</h2></div>
      {list.length === 0 ? <p className="empty">Nobody is on the waitlist.</p> : (
        <table><thead><tr><th>Customer</th><th>Wants</th><th>Date</th><th>Availability</th><th /></tr></thead>
          <tbody>{list.map((w) => {
            const live = w.status !== "booked" && w.date >= iso(new Date()), slots = live ? slotsFor(db, w) : [];
            return (
              <tr key={w.id}><td className="id">{w.name}<small className="hint"> · {w.phone}</small></td>
                <td>{svcOf(w)?.name || "Service removed"} · {w.staffId === "any" ? "anyone" : db.staff.find((s) => s.id === w.staffId)?.name}</td>
                <td>{shortDate(w.date)}</td>
                <td>{w.status === "booked" ? "Booked" : !live ? "Expired" : slots.length ? <strong>{slots.length} open · {slots.slice(0, 3).map(label).join(", ")}</strong> : "Still full"}{w.status === "notified" && <small className="hint"> · notified</small>}</td>
                <td className="row-act">
                  {slots.length > 0 && <button className="btn-primary small-btn" onClick={() => notify(w, slots)}>WhatsApp</button>}
                  {slots.length > 0 && <button className="btn-ghost small" onClick={() => book(w, slots)}>Book</button>}
                  <button className="btn-ghost small danger" onClick={() => store.del("waitlist", w.id)}>Remove</button></td></tr>);
          })}</tbody></table>)}
      <p className="hint">When a spot opens (for example after a cancellation), the entry shows as available. Notify them on WhatsApp, or book them directly.</p>
    </article>
  );
}
