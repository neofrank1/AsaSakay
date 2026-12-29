import { MapPin } from "lucide-react";
import Image from "next/image";
import { headers } from "next/headers";
import { Suspense } from "react";
import { homepageScope } from "@/lib/server/preview";
import { Finder } from "./components/finder";
import { HeaderActions } from "./components/header-actions";

export default function Home() {
  if (process.env.NODE_ENV === "development" && process.env.LOCAL_ROUTE_DEMO === "true") {
    return <Suspense fallback={<p role="status">Loading route finder…</p>}><LocalHome /></Suspense>;
  }
  return <Homepage demo={false} />;
}

async function LocalHome() {
  return <Homepage demo={homepageScope(await headers()) === "demo"} />;
}

function Homepage({ demo }: { demo: boolean }) {
  return (
    <>
      <header className="masthead flex items-center">
        <div className="wordmark flex items-center gap-2.5">
          <Image src="/icon.svg" width={40} height={40} alt="" unoptimized />
          AsaSakay
        </div>
        <div className="city flex items-center gap-1.5">
          <MapPin size={17} /> Mandaue City<span>, Cebu</span>
        </div>
        <HeaderActions demo={demo} />
      </header>
      {demo && <p className="demo-notice">Local test · Routes and stops are unverified</p>}
      <Finder scope={demo ? "demo" : "public"} />
    </>
  );
}
