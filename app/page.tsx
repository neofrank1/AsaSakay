import { MapPin } from "lucide-react";
import Image from "next/image";
import { Finder } from "./components/finder";
import { HeaderActions } from "./components/header-actions";

export default function Home() {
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
        <HeaderActions />
      </header>
      <Finder />
    </>
  );
}
