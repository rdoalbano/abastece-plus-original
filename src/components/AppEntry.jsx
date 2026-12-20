import { lazy, Suspense } from "react";
import AuthGate from "./AuthGate.jsx";
const AdminPanel = lazy(() => import("./AdminPanel.jsx"));
export default function AppEntry() {
  if (/^\/admin\/?$/.test(window.location.pathname)) return <Suspense fallback={<p role="status">Carregando painel…</p>}><AdminPanel/></Suspense>;
  return <AuthGate/>;
}
