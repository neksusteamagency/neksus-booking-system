import { useState } from "react";
import { Modal, Field } from "./ui.jsx";
import { shortDate } from "./store.js";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

// Per-person hours (inside business hours), days off, and which services they offer.
export default function ScheduleModal({ db, staff, onSave, onClose }) {
  const biz = db.settings.hours;
  const [hours, setHours] = useState(staff.hours || {});
  const [off, setOff] = useState(staff.daysOff || []);
  const [svc, setSvc] = useState(staff.serviceIds || []);
  const [nf, setNf] = useState({ from: "", to: "", note: "" });
  const [err, setErr] = useState("");
  const custom = (d, p) => setHours((h) => ({ ...h, [d]: { open: biz[d].open, from: biz[d].from, to: biz[d].to, ...h[d], ...p } }));
  const reset = (d) => setHours((h) => { const n = { ...h }; delete n[d]; return n; });
  const addOff = () => {
    if (!nf.from || !nf.to || nf.from > nf.to) return setErr("Choose a valid range: the first day must be on or before the last day.");
    setOff([...off, { from: nf.from, to: nf.to, note: nf.note.trim() }].sort((a, b) => a.from.localeCompare(b.from)));
    setNf({ from: "", to: "", note: "" }); setErr("");
  };
  const save = () => {
    for (const d of ORDER) if (hours[d]?.open && hours[d].from >= hours[d].to) return setErr(`${DAYS[d]}: closing time must be after opening time.`);
    onSave({ ...staff, hours, daysOff: off, serviceIds: svc });
  };
  return (
    <Modal title={`Schedule · ${staff.name}`} onClose={onClose}>
      <div className="form">
        <strong>Working days</strong>
        {ORDER.map((d) => { const h = hours[d]; return (
          <div key={d} className="hours-row sched">
            <strong>{DAYS[d]}</strong>
            {h ? (<>
              <label className="check"><input type="checkbox" checked={h.open} onChange={(e) => custom(d, { open: e.target.checked })} /> Works</label>
              <input type="time" aria-label={`${DAYS[d]} start`} disabled={!h.open} value={h.from} onChange={(e) => custom(d, { from: e.target.value })} />
              <input type="time" aria-label={`${DAYS[d]} end`} disabled={!h.open} value={h.to} onChange={(e) => custom(d, { to: e.target.value })} />
              <button className="btn-ghost small" onClick={() => reset(d)}>Business hours</button>
            </>) : (<>
              <span className="hint" style={{ gridColumn: "2 / 5" }}>{biz[d].open ? `Business hours ${biz[d].from}–${biz[d].to}` : "Business closed"}</span>
              <button className="btn-ghost small" disabled={!biz[d].open} onClick={() => custom(d, {})}>Customize</button>
            </>)}
          </div>); })}
        <strong>Days off</strong>
        {off.length === 0 && <p className="hint">No days off added.</p>}
        {off.map((o, i) => <div key={i} className="hours-row" style={{ gridTemplateColumns: "1fr auto" }}><span>{shortDate(o.from)}{o.to !== o.from && ` – ${shortDate(o.to)}`}{o.note && <small className="hint"> · {o.note}</small>}</span><button className="btn-ghost small danger" onClick={() => setOff(off.filter((_, j) => j !== i))}>Remove</button></div>)}
        <div className="three">
          <Field label="From"><input type="date" value={nf.from} onChange={(e) => setNf({ ...nf, from: e.target.value, to: nf.to || e.target.value })} /></Field>
          <Field label="To"><input type="date" value={nf.to} onChange={(e) => setNf({ ...nf, to: e.target.value })} /></Field>
          <Field label="Note"><input value={nf.note} onChange={(e) => setNf({ ...nf, note: e.target.value })} placeholder="Holiday" /></Field>
        </div>
        <button className="btn-ghost small" onClick={addOff}>Add days off</button>
        <strong>Services offered</strong>
        <p className="hint">Leave all unticked if this person offers every service.</p>
        {db.services.map((s) => <label key={s.id} className="check"><input type="checkbox" checked={svc.includes(s.id)} onChange={() => setSvc(svc.includes(s.id) ? svc.filter((x) => x !== s.id) : [...svc, s.id])} /> {s.name}</label>)}
        {err && <p className="error" role="alert">{err}</p>}
        <div className="form-actions"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save}>Save schedule</button></div>
      </div>
    </Modal>
  );
}
