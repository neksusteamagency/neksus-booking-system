import { useEffect, useState } from "react";
import { signOut } from "firebase/auth";
import { DEMO } from "./config.js";
import { useStore } from "./store.js";
import { auth, useAuth, useCloud } from "./cloud.js";
import App from "./App.jsx";
import { Booking } from "./pages.jsx";
import Login from "./Login.jsx";
import { Portal, CustomerAuth } from "./Portal.jsx";

const Loading = () => <div className="loading">Loading…</div>;
function DemoApp() { return <App store={useStore()} />; }
function StaffApp({ role, email, uid }) { return <App store={useCloud(true, uid, role)} session={{ role, email, uid, signOut: () => signOut(auth) }} />; }
function PublicBooking() { const store = useCloud(false); return store.ready ? <Booking store={store} /> : <Loading />; }
function PublicAccount() { const store = useCloud(false); return store.ready ? <CustomerAuth name={store.db.settings.business.name} /> : <Loading />; }
function CustomerApp({ user }) { const store = useCloud(false, user.uid); return store.ready ? <Portal user={user} store={store} /> : <Loading />; }

function CloudApp() {
  const a = useAuth();
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => { const f = () => setHash(window.location.hash); window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); }, []);
  if (a.loading) return <Loading />;
  if (a.user && a.role) return <StaffApp role={a.role} email={a.user.email} uid={a.user.uid} />;
  if (a.user && a.exists && !a.error) return <CustomerApp user={a.user} />;
  if (a.exists && !a.error && !a.user && hash === "#book") return <PublicBooking />;
  if (a.exists && !a.error && !a.user && hash === "#account") return <PublicAccount />;
  return <Login a={a} />;
}

export default function Root() { return DEMO ? <DemoApp /> : <CloudApp />; }
