import { Suspense } from "react";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, FlaskConical } from "lucide-react";
import { Finder } from "@/app/components/finder";
import { adminAccess } from "@/lib/server/auth";
import { localPreviewEnabled } from "@/lib/server/preview";

export const metadata = {
  title: "Draft route preview | AsaSakay",
  robots: { index: false, follow: false },
};

async function Preview() {
  const requestHeaders = await headers();
  if (!localPreviewEnabled(requestHeaders)) notFound();
  const access = await adminAccess(requestHeaders);
  if (access.status !== 200) redirect("/admin");
  return (
    <>
      <header className="masthead flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <FlaskConical size={18} /> Unverified · Local preview
        </span>
        <Link className="route-nav flex items-center gap-1" href="/admin">
          <ArrowLeft size={16} /> Admin
        </Link>
      </header>
      <Finder scope="preview" />
    </>
  );
}

export default function PreviewPage() {
  return <Suspense fallback={<p role="status">Checking access…</p>}><Preview /></Suspense>;
}
