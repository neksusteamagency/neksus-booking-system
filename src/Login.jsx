import { useState } from "react";
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from "firebase/auth";
import { writeBatch, doc } from "firebase/firestore";
import { auth, fs, biz } from "./cloud.js";
import { BUSINESS_ID } from "./config.js";
import { DEFAULT_SETTINGS } from "./store.js";
import { Field } from "./ui.jsx";

export const MSG = {
  "auth/invalid-credential": "Incorrect email or password.", "auth/invalid-email": "Enter a valid email address.",
  "auth/email-already-in-use": "An account with this email already exists.", "auth/weak-password": "Use a password with at least 8 characters.",
  "auth/too-many-requests": "Too many attempts. Try again in a few minutes.", "auth/network-request-failed": "Network error. Check your connection.",
  "auth/operation-not-allowed": "Email/password sign-in is not enabled in Firebase yet.",
};

export default function Login({ a }) {
  const setup = a.exists === false;
  const [f, setF] = useState({ email: "", pw: "", name: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const up = (k, v) => setF({ ...f, [k]: v });
  const down = a.error ? "Cannot reach the database. Check that Firestore is created and the rules are deployed." : "";

  if (a.user && !a.role) return (
    <div className="book-wrap"><div className="book"><h1>No access</h1>
      <p className="hint">{down || `${a.user.email} is not a member of this business.`}</p>
      <button className="btn-ghost" onClick={() => signOut(auth)}>Sign out</button></div></div>);

  const submit = async () => {
    setErr("");
    if (!/^\S+@\S+\.\S+$/.test(f.email)) return setErr("Enter a valid email address.");
    if (!f.pw) return setErr("Enter your password.");
    if (setup && !f.name.trim()) return setErr("Enter your business name.");
    if (setup && f.pw.length < 8) return setErr("Use a password with at least 8 characters.");
    setBusy(true);
    try {
      if (!setup) await signInWithEmailAndPassword(auth, f.email.trim(), f.pw);
      else {
        const { user } = await createUserWithEmailAndPassword(auth, f.email.trim(), f.pw);
        const b = writeBatch(fs);
        b.set(biz, { ownerId: user.uid, settings: { ...DEFAULT_SETTINGS, business: { ...DEFAULT_SETTINGS.business, name: f.name.trim(), email: f.email.trim() } } });
        b.set(doc(fs, "businesses", BUSINESS_ID, "members", user.uid), { role: "owner", email: f.email.trim() });
        await b.commit();
        await a.reload();
      }
    } catch (e) { setErr(MSG[e.code] || "Something went wrong. Please try again."); }
    setBusy(false);
  };

  return (
    <div className="book-wrap"><div className="book" onKeyDown={(e) => e.key === "Enter" && !busy && submit()}>
      <div className="brand"><span className="brand-mark">N</span><span className="brand-name dark">Neksus Booking</span></div>
      <h1>{setup ? "Set up your business" : "Sign in"}</h1>
      <div className="form">
        {setup && <Field label="Business name *"><input value={f.name} onChange={(e) => up("name", e.target.value)} /></Field>}
        <Field label="Email *"><input type="email" autoComplete="username" value={f.email} onChange={(e) => up("email", e.target.value)} /></Field>
        <Field label="Password *"><input type="password" autoComplete={setup ? "new-password" : "current-password"} value={f.pw} onChange={(e) => up("pw", e.target.value)} /></Field>
        {(err || down) && <p className="error" role="alert">{err || down}</p>}
        <button className="btn-primary wide" disabled={busy} onClick={submit}>{setup ? "Create business" : "Sign in"}</button>
        {!setup && <p className="hint">Customer? <a href="#account">Sign in or create an account</a> · <a href="#book">Book as a guest</a></p>}
      </div>
    </div></div>
  );
}
