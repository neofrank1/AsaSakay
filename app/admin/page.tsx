import type { Metadata } from "next";
import { headers } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { Map } from "lucide-react";
import { routeCatalog } from "@/db/inventory/catalog.mjs";
import { listRoutes } from "@/lib/server/admin-routes";
import { adminAccess } from "@/lib/server/auth";
import { localPreviewEnabled } from "@/lib/server/preview";
import { Dashboard, SignIn, SignOut } from "./workspace";
import "./admin.css";

export const metadata: Metadata = {
  title: "Route administration | AsaSakay",
  robots: { index: false, follow: false },
};

async function Workspace() {
  const requestHeaders = await headers();
  let access;
  let routes;
  try {
    access = await adminAccess(requestHeaders);
    if (access.status === 200) routes = await listRoutes();
  } catch {
    return (
      <section className="admin-notice" role="alert">
        <h1>Admin tools unavailable</h1>
        <p>Check the server configuration and database connection, then reload this page.</p>
      </section>
    );
  }
  if (access.status === 401) return <SignIn />;
  if (access.status === 403 || !routes) {
    return (
      <section className="admin-notice">
        <h1>Access restricted</h1>
        <p>This account doesn’t have administrator access.</p>
        <SignOut />
      </section>
    );
  }
  return <Dashboard name={access.name} routes={routes} codes={routeCatalog().map(({ code }) => code)} preview={localPreviewEnabled(requestHeaders)} />;
}

export default function AdminPage() {
  return (
    <>
      <header className="masthead flex items-center">
        <div className="wordmark flex items-center gap-2.5">
          <Image src="/icon.svg" width={40} height={40} alt="" unoptimized />
          AsaSakay
        </div>
        <span className="admin-badge">Admin</span>
        <Link className="ml-auto flex items-center gap-2 text-sm font-semibold" href="/">
          <Map size={17} /> Route finder
        </Link>
      </header>
      <main className="admin-page">
        <Suspense fallback={<p role="status" className="m-auto">Checking access…</p>}>
          <Workspace />
        </Suspense>
      </main>
    </>
  );
}
