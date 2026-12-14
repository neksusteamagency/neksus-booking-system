import { useEffect, useReducer, useCallback, useRef } from "react";

const KEY = "neksus-booking-v1";
export const STATUS = { confirmed: "Confirmed", pending: "Awaiting reply", done: "Completed", noshow: "No-show", cancelled: "Cancelled" };

export const DEFAULT_SETTINGS = {
  business: { name: "Main clinic", phone: "", email: "", address: "" },
  hours: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, { open: d !== 0, from: "09:00", to: "18:00" }])),
  slotStep: 30,
  packages: { mode: "off", allowPayPerVisit: true, expiryDays: 0, cancelRule: "refund", onlineSales: false },
  selfService: { minNoticeHours: 2, advanceDays: 60, allowCancel: true, cancelHours: 24, allowReschedule: true, rescheduleHours: 24 },
  reminders: { countryCode: "961", daysBefore: 1, template: "Hi {name}, this is a reminder of your {service} appointment on {date} at {time} with {staff}. Please reply to confirm, or let us know if you need to reschedule. {business}", waitlistTemplate: "Hi {name}, a spot just opened up for {service} on {date} (around {time}). Would you like it? {business}" },
  waitlist: { enabled: true },
  recurring: { maxOccurrences: 12 },
  housekeeping: { loadMonths: 6 },
};
export const mergeSettings = (s = {}) => ({ ...DEFAULT_SETTINGS, ...s, business: { ...DEFAULT_SETTINGS.business, ...s.business }, hours: { ...DEFAULT_SETTINGS.hours, ...s.hours }, packages: { ...DEFAULT_SETTINGS.packages, ...s.packages }, selfService: { ...DEFAULT_SETTINGS.selfService, ...s.selfService }, reminders: { ...DEFAULT_SETTINGS.reminders, ...s.reminders }, waitlist: { ...DEFAULT_SETTINGS.waitlist, ...s.waitlist }, recurring: { ...DEFAULT_SETTINGS.recurring, ...s.recurring }, housekeeping: { ...DEFAULT_SETTINGS.housekeeping, ...s.housekeeping } });

export const pad = (n) => String(n).padStart(2, "0");
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromIso = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = fromIso(s); d.setDate(d.getDate() + n); return iso(d); };
export const hm = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export const parseHm = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
export const label = (m) => `${Math.floor(m / 60) % 12 || 12}:${pad(m % 60)} ${m >= 720 ? "PM" : "AM"}`;
export const dur = (m) => (m < 60 ? `${m} min` : `${+(m / 60).toFixed(2)} hr`);
export const money = (n) => { const v = Number(n || 0); return `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`; };
export const METHODS = { cash: "Cash", card: "Card", transfer: "Bank transfer", other: "Other" };
export const digits = (s) => String(s || "").replace(/\D/g, "");
// Matches the same number written differently (03 123 456 vs +961 3 123 456): compare the last 7 digits.
export const phoneKey = (s) => { const d = digits(s); return d.length >= 7 ? d.slice(-7) : d; };
export const longDate = (s) => { const d = fromIso(s); return `${d.toLocaleDateString("en-US", { weekday: "long" })}, ${d.getDate()} ${d.toLocaleDateString("en-US", { month: "long" })}`; };
export const shortDate = (s) => { const d = fromIso(s); return `${d.toLocaleDateString("en-US", { weekday: "short" })}, ${d.getDate()} ${d.toLocaleDateString("en-US", { month: "short" })}`; };
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function dayHours(settings, date) {
  const h = settings.hours[fromIso(date).getDay()];
  return h && h.open ? { open: true, from: parseHm(h.from), to: parseHm(h.to) } : { open: false };
}
export function bounds(settings) {
  const o = Object.values(settings.hours).filter((h) => h.open);
  if (!o.length) return [9, 18];
  return [Math.floor(Math.min(...o.map((h) => parseHm(h.from))) / 60), Math.ceil(Math.max(...o.map((h) => parseHm(h.to))) / 60)];
}

// Package balance is derived from appointments, so it can never drift out of sync:
// completed = used, scheduled = reserved, cancelled/no-show = used only when the business burns sessions.
export function pkgStats(db, cp, ignoreApptId) {
  const burn = db.settings.packages.cancelRule === "burn";
  let consumed = 0, reserved = 0;
  for (const a of db.appts) {
    if (a.packageId !== cp.id || a.id === ignoreApptId) continue;
    if (a.status === "done") consumed++;
    else if (a.status === "noshow" || a.status === "cancelled") { if (burn) consumed++; }
    else reserved++;
  }
  return { consumed, reserved, left: cp.total - consumed - reserved };
}
export const pkgUsable = (db, cp, serviceId, date, ignoreApptId) =>
  cp.serviceIds.includes(serviceId) && (!cp.expiresAt || cp.expiresAt >= date) && pkgStats(db, cp, ignoreApptId).left > 0;
export function sessionsLeft(db, clientId) {
  const today = iso(new Date());
  const mine = db.clientPackages.filter((cp) => cp.clientId === clientId && (!cp.expiresAt || cp.expiresAt >= today));
  return mine.length ? mine.reduce((n, cp) => n + Math.max(0, pkgStats(db, cp).left), 0) : "—";
}

// Payments: appointments are billed at the service price (unless covered by a package); packages at their sale price.
export const clientName = (db, id) => db.clients.find((c) => c.id === id)?.name || "—";
export const paidFor = (db, key, id) => db.payments.filter((p) => p[key] === id).reduce((n, p) => n + p.amount, 0);
export function payLabel(db, p) {
  if (p.clientPackageId) return db.clientPackages.find((c) => c.id === p.clientPackageId)?.name || "Package";
  const a = db.appts.find((x) => x.id === p.apptId);
  return a ? `${db.services.find((s) => s.id === a.serviceId)?.name || "Appointment"} · ${shortDate(a.date)}` : "Appointment";
}
export function outstanding(db) {
  const out = [];
  for (const a of db.appts) {
    if (a.status !== "done" || a.packageId) continue;
    const due = (db.services.find((s) => s.id === a.serviceId)?.price || 0) - paidFor(db, "apptId", a.id);
    if (due > 0.001) out.push({ kind: "appointment", id: a.id, clientId: a.clientId, who: clientName(db, a.clientId) !== "—" ? clientName(db, a.clientId) : a.guest?.name || "—", label: payLabel(db, { apptId: a.id }), due });
  }
  for (const cp of db.clientPackages) {
    const due = cp.price - paidFor(db, "clientPackageId", cp.id);
    if (due > 0.001) out.push({ kind: "package", id: cp.id, clientId: cp.clientId, who: clientName(db, cp.clientId), label: cp.name, due });
  }
  return out;
}

export const findConflict = (appts, a) =>
  appts.find((x) => x.id !== a.id && x.staffId === a.staffId && x.date === a.date && x.status !== "cancelled" && a.start < x.start + x.len && x.start < a.start + a.len);

export function freeSlots(appts, staff, date, len, settings) {
  const now = Date.now(), ss = settings.selfService || {};
  const h = staffHours(settings, staff, date);
  if (!h.open || fromIso(date) > new Date(now + (ss.advanceDays ?? 60) * 864e5)) return [];
  const out = [];
  for (let t = h.from; t + len <= h.to; t += settings.slotStep || 30)
    if (startMs(date, t) - now >= (ss.minNoticeHours ?? 2) * 36e5 && !findConflict(appts, { staffId: staff.id, date, start: t, len })) out.push(t);
  return out;
}

// Staff hours = business hours, narrowed by the person's own hours and days off.
export function staffHours(settings, staff, date) {
  const b = dayHours(settings, date);
  if (!b.open) return b;
  if ((staff?.daysOff || []).some((d) => date >= d.from && date <= d.to)) return { open: false };
  const o = staff?.hours?.[fromIso(date).getDay()];
  if (!o) return b;
  if (!o.open) return { open: false };
  const from = Math.max(b.from, parseHm(o.from)), to = Math.min(b.to, parseHm(o.to));
  return from < to ? { open: true, from, to } : { open: false };
}
export const staffOffers = (staff, serviceId) => !staff?.serviceIds?.length || staff.serviceIds.includes(serviceId);
export const startMs = (date, start) => fromIso(date).getTime() + start * 60000;

// Manual WhatsApp reminders: build a wa.me link with a pre-filled message (no paid messaging service).
export function waLink(phone, text, cc = "961") {
  let d = digits(phone);
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = cc + d.replace(/^0+/, "");
  else if (d.length <= 8) d = cc + d;
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}
export const fill = (tpl, v) => tpl.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");
export const phoneOf = (db, a) => db.clients.find((c) => c.id === a.clientId)?.phone || a.guest?.phone || "";
export const msgVars = (db, a) => ({
  name: db.clients.find((c) => c.id === a.clientId)?.name || a.clientName || a.guest?.name || "",
  service: db.services.find((s) => s.id === a.serviceId)?.name || "", date: longDate(a.date), time: label(a.start),
  staff: db.staff.find((s) => s.id === a.staffId)?.name || "", business: db.settings.business.name,
});

function seed() {
  const date = iso(new Date());
  const services = [
    { id: "s1", name: "Consultation", duration: 60, price: 90 },
    { id: "s2", name: "Follow-up", duration: 30, price: 45 },
    { id: "s3", name: "Treatment", duration: 90, price: 150 },
    { id: "s4", name: "Assessment", duration: 60, price: 80 },
  ];
  const staff = [
    { id: "t1", name: "Dr. Sara Khalil", role: "General consultation" },
    { id: "t2", name: "Karim Aoun", role: "Treatments" },
    { id: "t3", name: "Rita Nassar", role: "Assessments" },
  ];
  const names = ["Maya Khoury", "Jad Mansour", "Nour Haddad", "Hadi Saleh", "Lina Aoun", "Rami Daher", "Dina Fares", "Omar Fares", "Tala Mansour", "Elie Saad", "Hala Younes", "Fadi Karam"];
  const clients = names.map((name, i) => ({ id: `c${i}`, name, phone: `+961 70 ${100000 + i * 7311}`, email: `${name.toLowerCase().replace(" ", ".")}@example.com` }));
  const A = (c, s, t, start, len, status) => ({ id: `a${c}`, clientId: `c${c}`, serviceId: s, staffId: t, date, start: start * 60, len: len * 60, status, notes: "" });
  const appts = [
    A(0, "s1", "t1", 9, 1, "done"), A(1, "s2", "t1", 10.5, 0.5, "done"), A(2, "s1", "t1", 11.5, 1, "confirmed"), A(3, "s3", "t1", 14, 1.5, "confirmed"),
    A(4, "s3", "t2", 9.5, 1.5, "done"), A(5, "s3", "t2", 12, 1, "confirmed"), A(6, "s2", "t2", 13.5, 0.5, "pending"), A(7, "s3", "t2", 15, 2, "confirmed"),
    A(8, "s4", "t3", 10, 1, "done"), A(9, "s4", "t3", 11, 1.5, "confirmed"), A(10, "s1", "t3", 13, 1, "confirmed"), A(11, "s2", "t3", 16, 1, "pending"),
  ];
  const packageTypes = [
    { id: "pt1", name: "Treatment x5", price: 600, sessions: 5, serviceIds: ["s3"] },
    { id: "pt2", name: "Wellness x10", price: 700, sessions: 10, serviceIds: ["s1", "s2", "s4"] },
  ];
  return { services, staff, clients, appts, packageTypes, clientPackages: [], payments: [], waitlist: [], settings: DEFAULT_SETTINGS };
}

function reducer(s, a) {
  if (a.t === "set") {
    const list = s[a.c], has = list.some((x) => x.id === a.item.id);
    return { ...s, [a.c]: has ? list.map((x) => (x.id === a.item.id ? a.item : x)) : [...list, a.item] };
  }
  if (a.t === "del") return { ...s, [a.c]: s[a.c].filter((x) => x.id !== a.id) };
  if (a.t === "settings") return { ...s, settings: a.v };
  return s;
}

function load() {
  try { const r = JSON.parse(localStorage.getItem(KEY)); if (r && r.appts && r.clients && r.services && r.staff) return { packageTypes: [], clientPackages: [], payments: [], waitlist: [], ...r, settings: mergeSettings(r.settings) }; } catch { /* fall through */ }
  return seed();
}

// Data layer: swap this hook's internals for Firestore in Phase 2; the UI only uses { db, set, del }.
export function useStore() {
  const [db, dispatch] = useReducer(reducer, null, load);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* storage unavailable */ } }, [db]);
  const set = useCallback((c, item) => { const full = { ...item, id: item.id || uid() }; dispatch({ t: "set", c, item: full }); return full; }, []);
  const del = useCallback((c, id) => dispatch({ t: "del", c, id }), []);
  const saveSettings = useCallback((v) => dispatch({ t: "settings", v }), []);
  const live = useRef(db);
  live.current = db;
  const book = useCallback(async (appt, guest) => {
    const s = live.current;
    if (findConflict(s.appts, appt)) throw new Error("conflict");
    const client = s.clients.find((c) => phoneKey(c.phone) === phoneKey(guest.phone)) || set("clients", guest);
    set("appts", { ...appt, clientId: client.id });
  }, [set]);
  const patch = useCallback((id, f) => { const a = live.current.appts.find((x) => x.id === id); if (a) set("appts", { ...a, ...f }); }, [set]);
  const joinWaitlist = useCallback(async (w) => { set("waitlist", { ...w, status: "waiting", createdAt: iso(new Date()) }); }, [set]);
  return { db, set, del, saveSettings, book, patch, joinWaitlist, ready: true, error: null };
}
