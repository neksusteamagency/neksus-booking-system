import { useEffect, useState } from "react";
import { STATUS, digits, phoneKey } from "./store.js";

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const f = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="card-head"><h2>{title}</h2><button className="step" onClick={onClose} aria-label="Close">×</button></div>
        {children}
      </div>
    </div>
  );
}

export const Field = ({ label, children }) => <label className="field"><span>{label}</span>{children}</label>;

const BADGE = { confirmed: "paid", pending: "pending", done: "shipped", noshow: "refunded", cancelled: "refunded" };
export const Badge = ({ status }) => <span className={`badge ${BADGE[status]}`}>{STATUS[status]}</span>;

export function Crud({ title, noun, items, fields, cols, onSave, onDelete, validate, inUse, rowExtra, q = "" }) {
  const [edit, setEdit] = useState(null);
  const [f, setF] = useState({});
  const [err, setErr] = useState("");
  const open = (it) => { setEdit(it || {}); setF(it ? { ...it } : Object.fromEntries(fields.map((x) => [x.k, ""]))); setErr(""); };
  const shown = items.filter((it) => !q || fields.some((x) => String(it[x.k] ?? "").toLowerCase().includes(q.toLowerCase()) || digits(it[x.k]).includes(digits(q) || "\u0000")));

  const save = () => {
    const out = { ...f };
    for (const x of fields) {
      const v = typeof out[x.k] === "string" ? out[x.k].trim() : out[x.k];
      if (x.req && (v === "" || v == null)) return setErr(`${x.label} is required.`);
      if (x.type === "number") { if (!(Number(v) >= 0) || (x.min && Number(v) < x.min)) return setErr(`${x.label} must be ${x.min ? `at least ${x.min}` : "a positive number"}.`); out[x.k] = Number(v); }
      else out[x.k] = v;
    }
    const msg = validate?.(out, edit); if (msg) return setErr(msg);
    onSave(out); setEdit(null);
  };
  const remove = (it) => {
    const msg = inUse?.(it); if (msg) return window.alert(msg);
    if (window.confirm(`Delete this ${noun}?`)) { onDelete(it.id); setEdit(null); }
  };

  return (
    <article className="card">
      <div className="card-head"><h2>{title} · {items.length}</h2><button className="btn-primary" onClick={() => open()}>Add {noun}</button></div>
      {shown.length === 0 ? <p className="empty">{items.length ? "No matches." : `No ${noun}s yet.`}</p> : (
        <table>
          <thead><tr>{cols.map((c) => <th key={c.label}>{c.label}</th>)}<th /></tr></thead>
          <tbody>{shown.map((it) => (
            <tr key={it.id}>
              {cols.map((c, i) => <td key={c.label} className={i === 0 ? "id" : ""}>{c.render ? c.render(it) : it[c.k] || "—"}</td>)}
              <td className="row-act">{rowExtra?.(it)}<button className="btn-ghost small" onClick={() => open(it)}>Edit</button><button className="btn-ghost small danger" onClick={() => remove(it)}>Delete</button></td>
            </tr>))}
          </tbody>
        </table>)}
      {edit && (
        <Modal title={edit.id ? `Edit ${noun}` : `Add ${noun}`} onClose={() => setEdit(null)}>
          <div className="form">
            {fields.map((x) => (
              <Field key={x.k} label={x.label + (x.req ? " *" : "")}>
                <input type={x.type || "text"} min={x.min} value={f[x.k] ?? ""} onChange={(e) => setF({ ...f, [x.k]: e.target.value })} />
              </Field>))}
            {err && <p className="error" role="alert">{err}</p>}
            <div className="form-actions"><button className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button><button className="btn-primary" onClick={save}>Save</button></div>
          </div>
        </Modal>)}
    </article>
  );
}

export function LinkModal({ client, db, onLink, onClose }) {
  const [sel, setSel] = useState("");
  const accounts = db.customers || [];
  const taken = new Set(db.clients.map((c) => c.customerUid).filter(Boolean));
  const same = (u) => phoneKey(u.phone) === phoneKey(client.phone);
  const free = accounts.filter((u) => !taken.has(u.id)).sort((a, b) => Number(same(b)) - Number(same(a)));
  const linked = accounts.find((u) => u.id === client.customerUid);
  return (
    <Modal title={`Account for ${client.name}`} onClose={onClose}>
      <div className="form">
        {client.customerUid ? (<>
          <p>Linked to <strong>{linked?.name || "a customer account"}</strong>{linked && <><br /><small className="hint">{linked.email} · {linked.phone}</small></>}</p>
          <p className="hint">The account holder can see this client's appointments and packages.</p>
          <div className="form-actions"><button className="btn-ghost" onClick={onClose}>Close</button><button className="btn-ghost danger" onClick={() => onLink(null)}>Unlink account</button></div>
        </>) : (<>
          <p className="notice">Linking lets the account holder see this client's full appointment and package history. Only link after confirming it is the same person.</p>
          <Field label="Customer account"><select value={sel} onChange={(e) => setSel(e.target.value)}><option value="">Select an account…</option>{free.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.email}{same(u) ? " · same phone" : ""}</option>)}</select></Field>
          {free.length === 0 && <p className="hint">There are no unlinked customer accounts yet.</p>}
          <div className="form-actions"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!sel} onClick={() => onLink(sel)}>Link account</button></div>
        </>)}
      </div>
    </Modal>
  );
}
