import { useCallback, useEffect, useRef, useState } from "react";
import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";
import { getAuth, onAuthStateChanged } from "firebase/auth";
import { initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager, doc, collection, onSnapshot, setDoc, getDoc, writeBatch, query, where, deleteField, updateDoc } from "firebase/firestore";
import { firebaseConfig, BUSINESS_ID as BID, RECAPTCHA_KEY } from "./config.js";
import { DEFAULT_SETTINGS, mergeSettings, uid, iso, startMs } from "./store.js";

const app = initializeApp(firebaseConfig);
// App Check: Firebase only accepts requests that come from this real site (blocks bots hitting the public pages).
export function attachAppCheck(a) {
  if (!RECAPTCHA_KEY) return;
  if (import.meta.env.DEV) self.FIREBASE_APPCHECK_DEBUG_TOKEN = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN || true;
  initializeAppCheck(a, { provider: new ReCaptchaV3Provider(RECAPTCHA_KEY), isTokenAutoRefreshEnabled: true });
}
attachAppCheck(app);
export const auth = getAuth(app);
export const fs = (() => { try { return initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); } catch { return getFirestore(app); } })();
export const biz = doc(fs, "businesses", BID);
const col = (n) => collection(fs, "businesses", BID, n);
const dref = (n, id) => doc(fs, "businesses", BID, n, id);
const clean = (o) => JSON.parse(JSON.stringify(o));
const byName = (a, b) => (a.name || "").localeCompare(b.name || "");
const list = (s) => s.docs.map((d) => ({ ...d.data(), id: d.id }));
// Each appointment locks its 15-minute units. A lock can only be created once, which makes double-booking impossible even for simultaneous online requests.
const lockIds = (a) => { const out = []; for (let t = Math.floor(a.start / 15) * 15; t < a.start + a.len; t += 15) out.push({ id: `${a.staffId}_${a.date}_${t}`, start: t }); return out; };
const lockDoc = (id, a, start, appt) => [dref("locks", id), { appt, date: a.date, staffId: a.staffId, start }];

export function useAuth() {
  const [s, setS] = useState({ loading: true, user: null, role: null, exists: null, error: false });
  const load = useCallback(async (u) => {
    try {
      if (!u) { const b = await getDoc(biz); return setS({ loading: false, user: null, role: null, exists: b.exists(), error: false }); }
      const m = await getDoc(doc(fs, "businesses", BID, "members", u.uid));
      setS({ loading: false, user: u, role: m.exists() ? m.data().role : null, exists: true, error: false });
    } catch { setS({ loading: false, user: u, role: null, exists: null, error: true }); }
  }, []);
  useEffect(() => onAuthStateChanged(auth, load), [load]);
  return { ...s, reload: () => load(auth.currentUser) };
}

// Same interface as the local demo store: { db, set, del, saveSettings, book, ready, error }
export function useCloud(staff, userId, role) {
  const [db, setDb] = useState({ services: [], staff: [], clients: [], appts: [], packageTypes: [], clientPackages: [], payments: [], requests: [], customers: [], members: [], waitlist: [], mine: [], myPackages: [], myRequests: [], profile: null, settings: DEFAULT_SETTINGS });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  const live = useRef(db);
  live.current = db;

  useEffect(() => {
    const need = new Set(["settings", "services", "staff", ...(staff ? (role === "provider" ? ["appts"] : ["clients", "packageTypes", "clientPackages", "payments", "requests", "customers", "waitlist", ...(role === "owner" ? ["members"] : [])]) : ["locks", ...(userId ? ["mine", "myPackages", "myRequests", "profile", "packageTypes"] : [])])]);
    const done = (k) => { need.delete(k); if (!need.size) setReady(true); };
    const fail = (e) => setError({ m: `Could not load data (${e.code}).` });
    const put = (k, sort) => (s) => { setDb((p) => ({ ...p, [k]: sort ? list(s).sort(byName) : list(s) })); done(k); };
    const un = [
      onSnapshot(biz, (s) => { if (s.exists()) setDb((p) => ({ ...p, settings: mergeSettings(s.data().settings) })); done("settings"); }, fail),
      onSnapshot(col("services"), put("services", true), fail),
      onSnapshot(col("staff"), put("staff", true), fail),
    ];
    if (staff && role === "provider") un.push(onSnapshot(query(col("appts"), where("providerUid", "==", userId)), put("appts"), fail));
    else if (staff) un.push(onSnapshot(col("clients"), put("clients", true), fail), onSnapshot(col("packageTypes"), put("packageTypes", true), fail), onSnapshot(col("clientPackages"), put("clientPackages"), fail), onSnapshot(col("payments"), put("payments"), fail), onSnapshot(col("packageRequests"), put("requests"), fail), onSnapshot(col("customers"), put("customers"), fail), onSnapshot(col("waitlist"), put("waitlist"), fail));
    else un.push(onSnapshot(query(col("locks"), where("date", ">=", iso(new Date()))), (s) => {
      setDb((p) => ({ ...p, appts: list(s).map((l) => ({ id: l.id, staffId: l.staffId, date: l.date, start: l.start, len: 15, status: "busy" })) })); done("locks");
    }, fail));
    if (staff && role === "owner") un.push(onSnapshot(col("members"), put("members"), fail));
    if (!staff && userId) {
      const mineQ = (n) => query(col(n), where("customerUid", "==", userId));
      un.push(
        onSnapshot(mineQ("appts"), put("mine"), fail),
        onSnapshot(mineQ("clientPackages"), put("myPackages"), fail),
        onSnapshot(mineQ("packageRequests"), put("myRequests"), fail),
        onSnapshot(col("packageTypes"), put("packageTypes", true), fail),
        onSnapshot(doc(fs, "businesses", BID, "customers", userId), (s) => { setDb((p) => ({ ...p, profile: s.exists() ? s.data() : null })); done("profile"); }, fail),
      );
    }
    return () => un.forEach((f) => f());
  }, [staff, userId, role]);

  // Housekeeping: staff load only the last N months of appointments (0 = everything) so big businesses stay fast.
  const [apptsReady, setApptsReady] = useState(false);
  const months = db.settings.housekeeping?.loadMonths ?? 6;
  useEffect(() => {
    if (!staff || role === "provider") return;
    const d = new Date(); d.setMonth(d.getMonth() - months);
    const q = months ? query(col("appts"), where("date", ">=", iso(d))) : col("appts");
    let recent = [], pkg = [];
    const push = () => setDb((p) => ({ ...p, appts: [...new Map([...pkg, ...recent].map((a) => [a.id, a])).values()] }));
    const bad = (e) => setError({ m: `Could not load data (${e.code}).` });
    const u1 = onSnapshot(q, (s) => { recent = list(s); push(); setApptsReady(true); }, bad);
    // Package sessions older than the window must still count, so appointments using a package are always loaded.
    const u2 = months ? onSnapshot(query(col("appts"), where("packageId", ">", "")), (s) => { pkg = list(s); push(); }, bad) : null;
    return () => { u1(); u2?.(); };
  }, [staff, role, months]);

  const run = useCallback((p) => p.catch((e) => setError({ m: e.code === "permission-denied" ? "You don't have permission to do that." : `Save failed (${e.code || e.message}).` })), []);
  const set = useCallback((c, item) => {
    const full = { ...item, id: item.id || uid() };
    const { id, ...data } = full;
    if (c === "appts") data.startMs = startMs(full.date, full.start);
    const b = writeBatch(fs);
    if (c === "appts") {
      const old = live.current.appts.find((x) => x.id === id);
      if (old) lockIds(old).forEach((l) => b.delete(dref("locks", l.id)));
      if (full.status !== "cancelled") lockIds(full).forEach((l) => b.set(...lockDoc(l.id, full, l.start, id)));
    }
    b.set(dref(c, id), clean(data));
    run(b.commit());
    return full;
  }, [run]);
  const del = useCallback((c, id) => {
    const b = writeBatch(fs);
    const old = c === "appts" && live.current.appts.find((x) => x.id === id);
    if (old) lockIds(old).forEach((l) => b.delete(dref("locks", l.id)));
    b.delete(dref(c, id));
    run(b.commit());
  }, [run]);
  const saveSettings = useCallback((v) => run(setDoc(biz, { settings: v }, { merge: true })), [run]);
  const book = useCallback(async (a, guest) => {
    const id = uid(), ls = lockIds(a), b = writeBatch(fs);
    ls.forEach((l) => b.set(...lockDoc(l.id, a, l.start, id)));
    b.set(dref("appts", id), clean({ ...a, guest, lockId: ls[0].id, startMs: startMs(a.date, a.start) }));
    await b.commit(); // fails atomically if any 15-minute unit is already taken
  }, []);
  // Staff-verified link between a client record and a customer account: copies the account id onto the client's history so the customer can see it.
  const linkCustomer = useCallback((clientId, customerUid) => run((async () => {
    const s = live.current, val = customerUid || deleteField();
    const refs = [dref("clients", clientId), ...s.appts.filter((a) => a.clientId === clientId).map((a) => dref("appts", a.id)), ...s.clientPackages.filter((c) => c.clientId === clientId).map((c) => dref("clientPackages", c.id))];
    for (let i = 0; i < refs.length; i += 400) { const b = writeBatch(fs); refs.slice(i, i + 400).forEach((r) => b.update(r, { customerUid: val })); await b.commit(); }
  })()), [run]);
  const chunked = async (ops) => { for (let i = 0; i < ops.length; i += 400) { const b = writeBatch(fs); ops.slice(i, i + 400).forEach(([r, p]) => b.update(r, p)); await b.commit(); } };
  // Providers only see appointments carrying their account id; linking a staff profile to a login stamps it on that profile's appointments.
  const linkProvider = useCallback((staffId, uid_) => run((async () => {
    const val = uid_ || deleteField();
    await chunked([[dref("staff", staffId), { uid: val }], ...live.current.appts.filter((a) => a.staffId === staffId).map((a) => [dref("appts", a.id), { providerUid: val }])]);
  })()), [run]);
  const patch = useCallback((id, fields) => run(updateDoc(dref("appts", id), clean(fields))), [run]);
  const backfill = useCallback(() => run((async () => { // adds the denormalised client name and provider id to older appointments
    const s = live.current, ops = [];
    for (const a of s.appts) {
      const p = {};
      if (a.clientName === undefined) { const n = s.clients.find((c) => c.id === a.clientId)?.name || a.guest?.name; if (n) p.clientName = n; }
      if (a.providerUid === undefined) p.providerUid = s.staff.find((x) => x.id === a.staffId)?.uid ?? null;
      if (a.startMs === undefined) p.startMs = startMs(a.date, a.start);
      if (Object.keys(p).length) ops.push([dref("appts", a.id), p]);
    }
    await chunked(ops);
  })()), [run]);
  // Erase a client's personal data; appointments and payments stay as anonymous records.
  const eraseClient = useCallback((clientId) => run((async () => {
    const s = live.current, c = s.clients.find((x) => x.id === clientId);
    await chunked([
      ...s.appts.filter((a) => a.clientId === clientId).map((a) => [dref("appts", a.id), { clientId: "", clientName: "Erased client", guest: deleteField(), customerUid: deleteField(), notes: "" }]),
      ...s.payments.filter((p) => p.clientId === clientId).map((p) => [dref("payments", p.id), { clientId: "" }]),
      ...s.clientPackages.filter((p) => p.clientId === clientId).map((p) => [dref("clientPackages", p.id), { clientId: "", customerUid: deleteField() }]),
    ]);
    const b = writeBatch(fs);
    b.delete(dref("clients", clientId));
    if (c?.customerUid) b.delete(dref("customers", c.customerUid));
    await b.commit();
  })()), [run]);
  const rescheduleMine = useCallback(async (a, date, start) => {
    const n = { ...a, date, start }, oldIds = lockIds(a), newIds = lockIds(n);
    const oldSet = new Set(oldIds.map((l) => l.id)), newSet = new Set(newIds.map((l) => l.id));
    const b = writeBatch(fs);
    oldIds.filter((l) => !newSet.has(l.id)).forEach((l) => b.delete(dref("locks", l.id)));
    newIds.filter((l) => !oldSet.has(l.id)).forEach((l) => b.set(...lockDoc(l.id, n, l.start, a.id)));
    b.update(dref("appts", a.id), { date, start, status: "pending", lockId: newIds[0].id, startMs: startMs(date, start) });
    await b.commit(); // fails atomically if the new time was just taken
  }, []);
  const joinWaitlist = useCallback((w) => setDoc(dref("waitlist", uid()), clean({ ...w, status: "waiting", createdAt: iso(new Date()), ...(userId ? { customerUid: userId } : {}) })), [userId]);
  const cancelMine = useCallback((a) => {
    const b = writeBatch(fs);
    b.update(dref("appts", a.id), { status: "cancelled" });
    lockIds(a).forEach((l) => b.delete(dref("locks", l.id)));
    run(b.commit());
  }, [run]);
  const requestPackage = useCallback((t, contact) => run(setDoc(dref("packageRequests", uid()), clean({ customerUid: userId, typeId: t.id, name: t.name, price: t.price, sessions: t.sessions, serviceIds: t.serviceIds, status: "requested", contact, createdAt: iso(new Date()) }))), [run, userId]);
  const saveProfile = useCallback((p) => run(setDoc(dref("customers", userId), clean(p))), [run, userId]);
  return { db, set, del, saveSettings, book, linkCustomer, patch, linkProvider, backfill, inviteMember: role === "owner", eraseClient, rescheduleMine, joinWaitlist, cancelMine, requestPackage, saveProfile, customerPortal: true, ready: ready && (apptsReady || !staff || role === "provider"), error };
}
