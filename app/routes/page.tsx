import type { Metadata } from "next";
import Image from "next/image";
import { TriangleAlert } from "lucide-react";
import { HeaderActions } from "@/app/components/header-actions";
import { routeCatalog } from "@/db/inventory/catalog.mjs";
import { RouteList } from "./route-list";
import "./routes.css";

export const metadata: Metadata = {
  title: "Cebu jeepney routes | AsaSakay",
  description: "Browse unverified jeepney routes and mapped stops in Cebu. Confirm service and boarding locations locally.",
};

export default function RoutesPage() {
  const routes = routeCatalog();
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
          <p className="intro">These routes come from Lugar.ph and OpenStreetMap. Confirm current service and boarding locations locally.</p>
          <RouteList routes={routes} />
          <footer className="mt-6 text-sm">
            <a href="https://github.com/lugarph/lugar-ph-routes">Lugar.ph</a> · DOTC Cebu archive ·
            {" "}© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> ·
            {" "}<a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a>
          </footer>
        </div>
      </main>
    </>
  );
}
