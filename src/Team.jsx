import { useState } from "react";
import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut } from "firebase/auth";
import { Modal, Field } from "./ui.jsx";
import { auth, attachAppCheck } from "./cloud.js";
import { firebaseConfig } from "./config.js";

const ROLES = { owner: "Admin: full access", receptionist: "Receptionist: all bookings, clients and payments", provider: "Provider: sees only their own bookings" };
const SHORT = { owner: "Admin", receptionist: "Receptionist", staff: "Receptionist", provider: "Provider" };
const ERR = { "auth/email-already-in-use": "This email already has an account. Use a different email address.", "auth/invalid-email": "Enter a valid email address.", "auth/network-request-failed": "Network error. Check your connection.", "permission-denied": "You don't have permission to do that." };

// A second Firebase app instance lets the admin create a login without being signed out.
const inviteApp = () => {
  if (getApps().some((x) => x.name === "invite")) return getApp("invite");
  const a = initializeApp(firebaseConfig, "invite");
  attachAppCheck(a);
  return a;
};
async function createLogin(email) {
  const a2 = getAuth(inviteApp());
  const { user } = await createUserWithEmailAndPassword(a2, email, crypto.randomUUID() + "-Aa1!"); // never shown: the person sets their own via the email
  await signOut(a2);
  return user.uid;
}

function MemberForm({ db, member, self, lastOwner, onSave, onClose }) {
  const [f, setF] = useState({ name: "", email: "", role: "receptionist", staffId: "", ...member });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const free = db.staff.filter((s) => !s.uid || s.uid === member?.id);
  const submit = async () => {
    if (!f.name?.trim()) return setErr("Name is required.");
    if (!member && !/^\S+@\S+\.\S+$/.test(f.email.trim())) return setErr("Enter a valid email address.");
    if (f.role === "provider" && !f.staffId) return setErr("Choose which staff profile this provider is. Create it on the Staff page first.");
    if (member?.role === "owner" && f.role !== "owner" && (self || lastOwner)) return setErr(self ? "You can't change your own role." : "Keep at least one admin.");
    setBusy(true);
    try { await onSave({ ...f, name: f.name.trim(), email: f.email.trim() }); }
    catch (e) { setErr(ERR[e.code] || "Something went wrong. Please try again."); setBusy(false); }
  };
  return (
    <Modal title={member ? "Edit team member" : "Invite team member"} onClose={onClose}>
      <div className="form">
        <Field label="Name *"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Email *"><input type="email" disabled={!!member} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Role *"><select value={f.role === "staff" ? "receptionist" : f.role} disabled={self} onChange={(e) => setF({ ...f, role: e.target.value })}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        {f.role === "provider" && (
          <Field label="Staff profile *"><select value={f.staffId || ""} onChange={(e) => setF({ ...f, staffId: e.target.value })}><option value="">Select a profile…</option>{free.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>)}
        {!member && <p className="hint">They'll get an email with a link to set their password, then sign in on the staff login page.</p>}
        {err && <p className="error" role="alert">{err}</p>}
        <div className="form-actions"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy} onClick={submit}>{member ? "Save" : "Send invite"}</button></div>
      </div>
    </Modal>
  );
}

export default function Team({ db, store, session }) {
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState("");
  const members = [...(db.members || [])].sort((a, b) => (a.name || a.email || "").localeCompare(b.name || b.email || ""));
  const owners = members.filter((m) => m.role === "owner").length;
  const sname = (id) => db.staff.find((s) => s.id === id)?.name || "—";

  const save = async (f) => {
    const prov = f.role === "provider";
    if (!form.id) {
      const uid = await createLogin(f.email);
      store.set("members", { id: uid, email: f.email, name: f.name, role: f.role, ...(prov ? { staffId: f.staffId } : {}) });
      if (prov) store.linkProvider(f.staffId, uid);
      try { await sendPasswordResetEmail(auth, f.email); setMsg(`Invite sent to ${f.email}.`); }
      catch { setMsg(`Account created for ${f.email}, but the email couldn't be sent. Use "Resend invite".`); }
    } else {
      if (form.staffId && (!prov || form.staffId !== f.staffId)) store.linkProvider(form.staffId, null);
      store.set("members", { id: form.id, email: form.email, name: f.name, role: f.role, ...(prov ? { staffId: f.staffId } : {}) });
      if (prov) store.linkProvider(f.staffId, form.id);
      setMsg("Team member updated.");
    }
    setForm(null);
  };
  const remove = (m) => {
    if (!window.confirm(`Remove ${m.name || m.email}? They will no longer be able to open the staff side.`)) return;
    if (m.staffId) store.linkProvider(m.staffId, null);
    store.del("members", m.id);
  };
  const resend = async (m) => {
    try { await sendPasswordResetEmail(auth, m.email); setMsg(`Password email sent to ${m.email}.`); } catch { setMsg("Couldn't send the email. Try again shortly."); }
  };

  return (
    <article className="card">
      <div className="card-head"><h2>Team · {members.length}</h2><button className="btn-primary" onClick={() => { setMsg(""); setForm({}); }}>Invite team member</button></div>
      {msg && <p className="notice" role="status">{msg}</p>}
      <table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Staff profile</th><th /></tr></thead>
        <tbody>{members.map((m) => {
          const self = m.id === session.uid;
          return (
            <tr key={m.id}><td className="id">{m.name || "—"}{self && <small className="hint"> · you</small>}</td><td>{m.email}</td><td>{SHORT[m.role] || m.role}</td><td>{m.role === "provider" ? sname(m.staffId) : "—"}</td>
              <td className="row-act">{!self && <button className="btn-ghost small" onClick={() => resend(m)}>Resend invite</button>}
                <button className="btn-ghost small" onClick={() => { setMsg(""); setForm(m); }}>Edit</button>
                {!self && <button className="btn-ghost small danger" onClick={() => remove(m)}>Remove</button>}</td></tr>);
        })}</tbody></table>
      <p className="hint">Providers see only the bookings assigned to their staff profile. Create the profile on the Staff page first. Each person needs their own email address.</p>
      {form && <MemberForm db={db} member={form.id ? form : null} self={form.id === session.uid} lastOwner={owners <= 1} onClose={() => setForm(null)} onSave={save} />}
    </article>
  );
}
