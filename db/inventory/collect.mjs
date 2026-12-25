// Only read public route listings. Never treat stop names as boarding coordinates.
import { readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const base = "https://www.jtransit.app/routes";
const cache = process.argv[2];

async function page(code) {
  if (cache) return readFile(`${cache}/${code ? `pages/${code}` : "routes"}.html`, "utf8");
  if (code) await delay(1000);
  const response = await fetch(code ? `${base}/${code}` : base, {
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`JTransit ${code ?? "directory"}: HTTP ${response.status}`);
  return response.text();
}

function stopName(value) {
  const name = value.trim()
    .replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
  if (!name || /<|&[#\w]+;/.test(name)) throw new Error(`Unexpected stop markup: ${name}`);
  return name;
}

// JTransit's "Plan a trip" link identifies a place, not a boarding point.
function plannerPin(html, code) {
  const links = new Set(Array.from(html.matchAll(/href="(\/\?to=[^"]+)"/g), (m) => m[1]));
  if (!links.size) return null;
  const params = new URL([...links][0].replaceAll("&amp;", "&"), base).searchParams;
  const name = params.get("toName")?.trim();
  const pair = params.get("to")?.split(",") ?? [];
  const [lat, lng] = pair.map(Number);
  if (links.size !== 1 || !name || pair.length !== 2 || !pair.every((s) => s.trim()) ||
      !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) {
    throw new Error(`Review trip planner link for ${code}`);
  }
  return { name, lng, lat };
}

const directory = await page();
const listings = directory.matchAll(/<li><a href="\/routes\/([\w-]+)"([^]*?)<\/li>/g);
const codes = new Set();
for (const [, code, row] of listings) {
  if (row.includes(">jeepney route<")) codes.add(code);
}
if (!codes.size) throw new Error("No jeepneys found. Check the directory layout.");

const routes = [];
for (const code of codes) {
  const html = (await page(code)).replaceAll("<!-- -->", "");
  if (!html.includes(`>${code} jeepney route, Cebu</h1>`)) throw new Error(`Unexpected page for ${code}`);
  const directions = [];
  for (const [, label, count, list] of html.matchAll(/<h3[^>]*>(Outbound|Inbound) \((\d+)\)<\/h3><ol[^>]*>(.*?)<\/ol>/gs)) {
    const stops = Array.from(list.matchAll(/<span class="leading-snug">(.*?)<\/span>/gs), (m) => stopName(m[1]));
    if (stops.length !== Number(count)) throw new Error(`Stop count mismatch for ${code} ${label}`);
    directions.push({ label, stops });
  }
  if (directions.length !== (html.match(/<ol\b/g) ?? []).length ||
      (!directions.length && html.includes("leading-snug"))) {
    throw new Error(`Review direction markup for ${code}`);
  }
  if (!directions.length) console.warn(`${code}: no stop list in public HTML`);
  routes.push({ code, source: `${base}/${code}`, plannerPin: plannerPin(html, code), directions });
}

const inventory = {
  kind: "unverified",
  retrievedOn: new Date().toISOString().slice(0, 10),
  source: base,
  attribution: "Route data © OpenStreetMap contributors via JTransit",
  license: "https://opendatacommons.org/licenses/odbl/1-0/",
  routes,
};
await writeFile(new URL("jtransit.json", import.meta.url), JSON.stringify(inventory, null, 2) + "\n");
console.log(`Saved ${routes.length} unverified jeepney routes for review.`);
