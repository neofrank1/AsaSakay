import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "AsaSakay | Mandaue Jeepney Finder",
  description: "Find nearby jeepney routes, verified boarding points and directions in Mandaue City, Cebu.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geist.variable} antialiased`}>
      <body>
        {children}
        {process.env.VERCEL === "1" && <>
          <Analytics />
          <SpeedInsights />
        </>}
      </body>
    </html>
  );
}
