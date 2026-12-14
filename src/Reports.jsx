import { useMemo, useState } from "react";
import { money, iso, addDays, fromIso, shortDate, pkgStats, payLabel, clientName, METHODS } from "./store.js";

const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);
const group = (a, key, val) => { const m = new Map(); for (const x of a) m.set(key(x), (m.get(key(x)) || 0) + val(x)); return [...m].sort((x, y) => y[1] - x[1]); };

function compute(db, from, to, days, today) {
  const pays = db.payments.filter((p) => p.date >= from && p.date <= to);
  const appts = db.appts.filter((a) => a.date >= from && a.date <= to);
  const done = appts.filter((a) => a.status === "done"), noshow = appts.filter((a) => a.status === "noshow"), cancelled = appts.filter((a) => a.status === "cancelled");
  const size = Math.ceil(days / 14);
  const bars = Array.from({ length: Math.ceil(days / size) }, (_, i) => { const s = addDays(from, i * size), e = addDays(s, size - 1); return { s, v: sum(pays.filter((p) => p.date >= s && p.date <= e), (p) => p.amount) }; });
  const srcOf = (p) => (p.clientPackageId ? "Packages" : db.services.find((s) => s.id === db.appts.find((a) => a.id === p.apptId)?.serviceId)?.name || "Other");
  const soon = addDays(today, 14);
  return {
    pays, bars, revenue: sum(pays, (p) => p.amount), refunds: -sum(pays.filter((p) => p.amount < 0), (p) => p.amount),
    bySource: group(pays, srcOf, (p) => p.amount), byMethod: group(pays, (p) => METHODS[p.method] || p.method, (p) => p.amount),
    booked: appts.length - cancelled.length, done: done.length, noshow: noshow.length, cancelled: cancelled.length,
    rate: done.length + noshow.length ? Math.round((noshow.length * 100) / (done.length + noshow.length)) : 0,
    byStaff: db.staff.map((s) => ({ name: s.name, done: done.filter((a) => a.staffId === s.id).length, hrs: sum(appts.filter((a) => a.staffId === s.id && a.status !== "cancelled"), (a) => a.len) / 60 })),
    top: group(appts.filter((a) => a.status !== "cancelled"), (a) => db.services.find((s) => s.id === a.serviceId)?.name || "Removed service", () => 1).slice(0, 5),
    sold: db.clientPackages.filter((c) => c.purchasedAt >= from && c.purchasedAt <= to), usedSessions: done.filter((a) => a.packageId).length,
    expiring: db.clientPackages.map((cp) => ({ cp, left: pkgStats(db, cp).left })).filter(({ cp, left }) => left > 0 && cp.expiresAt && cp.expiresAt >= today && cp.expiresAt <= soon),
  };
}

export default function Reports({ db }) {
  const today = iso(new Date());
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);
  const days = from && to ? Math.round((fromIso(to) - fromIso(from)) / 864e5) + 1 : 0;
  const valid = days >= 1 && days <= 366;
  const r = useMemo(() => (valid ? compute(db, from, to, days, today) : null), [db, from, to, days, valid, today]);
  const preset = (n) => { setFrom(addDays(today, -(n - 1))); setTo(today); };

  const exportCsv = () => {
    const t = (v) => { const s = String(v ?? ""); return /^[=+\-@]/.test(s) ? `'${s}` : s; }; // block spreadsheet formula injection
    const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [["Date", "Client", "For", "Method", "Amount", "Note"], ...[...r.pays].sort((a, b) => a.date.localeCompare(b.date)).map((p) => [p.date, t(clientName(db, p.clientId)), t(payLabel(db, p)), METHODS[p.method] || p.method, p.amount, t(p.note)])];
    const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map((x) => x.map(q).join(",")).join("\n")], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = `payments-${from}-to-${to}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  const max = r ? Math.max(1, ...r.bars.map((b) => b.v)) : 1;
  const Tbl = ({ head, rows }) => rows.length === 0 ? <p className="empty">No data in this range.</p> : (
    <table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((x, i) => <tr key={i}>{x.map((c, j) => <td key={j} className={j === 0 ? "id" : ""}>{c}</td>)}</tr>)}</tbody></table>);

  return (
    <>
      <article className="card">
        <div className="range">
          <div className="seg"><button onClick={() => preset(7)}>7 days</button><button onClick={() => preset(30)}>30 days</button><button onClick={() => { setFrom(today.slice(0, 8) + "01"); setTo(today); }}>This month</button></div>
          <input className="date-pick" type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} />
          <span className="hint">to</span>
          <input className="date-pick" type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} />
          <button className="btn-ghost small" disabled={!r || r.pays.length === 0} onClick={exportCsv}>Export payments (CSV)</button>
        </div>
        {!valid && <p className="error" role="alert">Choose a valid range of up to one year.</p>}
      </article>
      {r && (<>
        <section className="stats">
          {[["Revenue", money(r.revenue), r.refunds ? `After ${money(r.refunds)} refunded` : "No refunds"], ["Appointments", r.booked, `${r.done} completed`],
            ["No-show rate", `${r.rate}%`, `${r.noshow} no-show${r.noshow === 1 ? "" : "s"}, ${r.cancelled} cancelled`], ["Packages sold", r.sold.length, `${money(sum(r.sold, (c) => c.price))} · ${r.usedSessions} sessions used`]].map(([l, v, n]) => (
            <article key={l} className="stat"><small>{l}</small><strong>{v}</strong><span>{n}</span></article>))}
        </section>
        <article className="card">
          <div className="card-head"><h2>Revenue</h2></div>
          <div className="bars">{r.bars.map((b) => <div key={b.s} className="bar-col" title={`${shortDate(b.s)}: ${money(b.v)}`}><div className={b.v === Math.max(...r.bars.map((x) => x.v)) && b.v > 0 ? "bar hi" : "bar"} style={{ height: `${Math.max(0, (b.v / max) * 100)}%` }} /><small>{fromIso(b.s).getDate()}/{fromIso(b.s).getMonth() + 1}</small></div>)}</div>
        </article>
        <div className="pair">
          <article className="card"><div className="card-head"><h2>Revenue by source</h2></div><Tbl head={["Source", "Revenue"]} rows={r.bySource.map(([k, v]) => [k, money(v)])} /></article>
          <article className="card"><div className="card-head"><h2>By payment method</h2></div><Tbl head={["Method", "Revenue"]} rows={r.byMethod.map(([k, v]) => [k, money(v)])} /></article>
          <article className="card"><div className="card-head"><h2>Staff</h2></div><Tbl head={["Staff", "Completed", "Hours booked"]} rows={r.byStaff.map((s) => [s.name, s.done, +s.hrs.toFixed(1)])} /></article>
          <article className="card"><div className="card-head"><h2>Top services</h2></div><Tbl head={["Service", "Bookings"]} rows={r.top} /></article>
        </div>
        <article className="card">
          <div className="card-head"><h2>Packages expiring in 14 days</h2></div>
          <Tbl head={["Client", "Package", "Sessions left", "Expires"]} rows={r.expiring.map(({ cp, left }) => [clientName(db, cp.clientId), cp.name, left, shortDate(cp.expiresAt)])} />
        </article>
      </>)}
    </>
  );
}
