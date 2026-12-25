import type { Metadata } from "next";
import Image from "next/image";
import { TriangleAlert } from "lucide-react";
import { HeaderActions } from "@/app/components/header-actions";
import inventory from "@/db/inventory/jtransit.json";
import { RouteList } from "./route-list";
import "./routes.css";

export const metadata: Metadata = {
  title: "Cebu jeepney routes | AsaSakay",
  description: "Browse unverified JTransit route codes and listed stops in Cebu. Confirm service and boarding locations locally.",
};

export default function RoutesPage() {
  // Only share the public listings. Planner pins and private admin edits stay out of the directory.
  const routes = inventory.routes.map(({ code, directions }) => ({
    code, directions: directions.map(({ label, stops }) => ({ label, stops })),
  })).sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));

  return (
    <>
      <header className="masthead flex items-center">
        <div className="wordmark flex items-center gap-2.5">
          <Image src="/icon.svg" width={40} height={40} alt="" unoptimized />
          AsaSakay
        </div>
        <HeaderActions directory />
      </header>
      <main className="route-directory">
        <div className="mx-auto max-w-4xl">
          <div className="flex flex-wrap items-center gap-3">
            <h1>Cebu jeepney routes</h1>
            <span className="unverified flex items-center gap-1.5"><TriangleAlert size={15} /> Unverified</span>
          </div>
          <p className="intro">These JTransit listings may be incomplete. Confirm the route and where to board
            locally. Only verified boarding points appear in nearby search.</p>
          <RouteList routes={routes} />
          <footer className="mt-6 text-sm">
            <a href={inventory.source}>JTransit</a> · Snapshot from {inventory.retrievedOn}<br />
            {inventory.attribution} · <a href={inventory.license}>ODbL 1.0</a>
          </footer>
        </div>
      </main>
    </>
  );
}
