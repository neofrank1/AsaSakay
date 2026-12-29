import type { Metadata } from "next";
import Image from "next/image";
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
        <RouteList routes={routes} />
      </main>
    </>
  );
}
