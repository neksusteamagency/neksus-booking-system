import { useState } from "react";
import { Calendar } from "./pages.jsx";
import { iso, addDays, fromIso, hm, label, shortDate, bounds, dayHours } from "./store.js";

const ROW = 64;
const monday = (s) => addDays(s, -((fromIso(s).getDay() + 6) % 7));
const shiftMonth = (s, n) => { const d = fromIso(s); d.setDate(1); d.setMonth(d.getMonth() + n); return iso(d); };
const who = (db, a) => db.clients.find((c) => c.id === a.clientId)?.name || a.clientName || a.guest?.name || "Unknown client";
const svcName = (db, a) => db.services.find((s) => s.id === a.serviceId)?.name || "Service removed";

// Greedy columns so simultaneous appointments sit side by side instead of overlapping.
function layout(list) {
  const items = [], ends = [];
  for (const a of [...list].sort((x, y) => x.start - y.start)) {
    let c = ends.findIndex((e) => e <= a.start);
    if (c < 0) { c = ends.length; ends.push(0); }
    ends[c] = a.start + a.len;
    items.push({ a, c });
  }
  return { items, cols: Math.max(1, ends.length) };
}

function Week({ db, date, staffId, openForm }) {
  const today = iso(new Date());
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday(date), i));
  const all = db.appts.filter((a) => a.date >= days[0] && a.date <= days[6] && a.status !== "cancelled" && (staffId === "all" || a.staffId === staffId));
  let [S, E] = bounds(db.settings);
  for (const a of all) { S = Math.min(S, Math.floor(a.start / 60)); E = Math.max(E, Math.ceil((a.start + a.len) / 60)); }
  const cols = "70px repeat(7, 1fr)";
  const click = (e, d) => {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    openForm({ date: d, start: Math.min(E * 60 - 15, S * 60 + Math.floor(((y / ROW) * 60) / 15) * 15), ...(staffId !== "all" ? { staffId } : {}) });
  };
  return (
    <div className="cal-scroll"><div className="cal-grid wk">
      <div className="cal-head" style={{ gridTemplateColumns: cols }}><div />{days.map((d) => <div key={d} className={d === today ? "cal-staff today" : "cal-staff"}><div><strong>{shortDate(d)}</strong></div></div>)}</div>
      <div className="cal-body" style={{ height: (E - S) * ROW, gridTemplateColumns: cols }}>
        <div className="gutter">{Array.from({ length: E - S }, (_, i) => <span key={i} style={{ top: i * ROW }}>{label((S + i) * 60)}</span>)}</div>
        {days.map((d) => {
          const h = dayHours(db.settings, d), { items, cols: n } = layout(all.filter((a) => a.date === d));
          return (
            <div key={d} className="lane" onClick={(e) => click(e, d)}>
              {Array.from({ length: E - S }, (_, i) => <i key={i} className="hline" style={{ top: i * ROW }} />)}
              {h.open ? <>
                {h.from > S * 60 && <i className="shade" style={{ top: 0, height: ((h.from - S * 60) / 60) * ROW }} />}
                {h.to < E * 60 && <i className="shade" style={{ top: ((h.to - S * 60) / 60) * ROW, height: ((E * 60 - h.to) / 60) * ROW }} />}
              </> : <i className="shade" style={{ top: 0, height: (E - S) * ROW }} />}
              {items.map(({ a, c }) => (
                <button key={a.id} className={`appt ${a.status === "done" || a.status === "noshow" || a.date < today ? "done" : "next"}`} title={`${label(a.start)} · ${who(db, a)} · ${svcName(db, a)}`}
                  style={{ top: ((a.start - S * 60) / 60) * ROW + 2, height: (a.len / 60) * ROW - 4, left: `calc(${(c * 100) / n}% + 2px)`, width: `calc(${100 / n}% - 4px)`, right: "auto" }}
                  onClick={(e) => { e.stopPropagation(); openForm(a); }}>
                  <strong>{who(db, a)}</strong><small>{svcName(db, a)}</small>
                </button>))}
            </div>);
        })}
      </div>
    </div></div>
  );
}

function Month({ db, date, staffId, setDate, setView }) {
  const today = iso(new Date()), ym = date.slice(0, 7);
  const start = monday(ym + "-01");
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const rows = cells.slice(35).every((d) => d.slice(0, 7) !== ym) ? 35 : 42;
  const byDay = new Map();
  for (const a of db.appts) {
    if (a.status === "cancelled" || (staffId !== "all" && a.staffId !== staffId)) continue;
    byDay.set(a.date, [...(byDay.get(a.date) || []), a]);
  }
  return (
    <div className="month">
      <div className="mhead">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="mgrid">
        {cells.slice(0, rows).map((d) => {
          const list = (byDay.get(d) || []).sort((x, y) => x.start - y.start);
          const cls = ["mcell", d.slice(0, 7) !== ym && "out", !dayHours(db.settings, d).open && "closed", d === today && "today"].filter(Boolean).join(" ");
          return (
            <button key={d} className={cls} aria-label={`${shortDate(d)}, ${list.length} appointments`} onClick={() => { setDate(d); setView("day"); }}>
              <span className="mnum">{+d.slice(8)}</span>
              {list.slice(0, 3).map((a) => <span key={a.id} className="chip">{hm(a.start)} {who(db, a)}</span>)}
              {list.length > 3 && <span className="more">+{list.length - 3} more</span>}
            </button>);
        })}
      </div>
    </div>
  );
}

export function CalendarPage(props) {
  const { db, date, setDate, openForm } = props;
  const [view, setView] = useState("day");
  const [staffId, setStaffId] = useState("all");
  const today = iso(new Date());
  const step = (n) => setDate(view === "week" ? addDays(date, 7 * n) : shiftMonth(date, n));
  const title = view === "week" ? `${shortDate(monday(date))} – ${shortDate(addDays(monday(date), 6))}` : fromIso(date).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  return (
    <>
      <div className="view-bar">
        <div className="seg">{["day", "week", "month"].map((v) => <button key={v} className={v === view ? "active" : ""} onClick={() => setView(v)}>{v[0].toUpperCase() + v.slice(1)}</button>)}</div>
        {view !== "day" && (
          <div className="date-nav">
            <button className="step" aria-label="Previous" onClick={() => step(-1)}>‹</button><h2>{title}</h2><button className="step" aria-label="Next" onClick={() => step(1)}>›</button>
            <button className="btn-ghost small" onClick={() => setDate(today)}>Today</button>
            <select className="select" aria-label="Staff" value={staffId} onChange={(e) => setStaffId(e.target.value)}><option value="all">All staff</option>{db.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </div>)}
      </div>
      {view === "day" ? <Calendar {...props} /> : <article className="card">{view === "week" ? <Week db={db} date={date} staffId={staffId} openForm={openForm} /> : <Month db={db} date={date} staffId={staffId} setDate={setDate} setView={setView} />}</article>}
    </>
  );
}
