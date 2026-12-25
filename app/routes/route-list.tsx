"use client";

import { Button, Input, TextField } from "@heroui/react";
import { ChevronDown, ExternalLink, Search, X } from "lucide-react";
import { useState } from "react";

type Listing = { code: string; directions: { label: string; stops: string[] }[] };

function normalize(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

export function RouteList({ routes }: { routes: Listing[] }) {
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState("");
  const query = normalize(search.trim());
  const matches = (name: string) => normalize(name).includes(query);
  const visible = routes.filter(({ code, directions }) =>
    matches(code) || directions.some(({ stops }) => stops.some(matches)));

  return (
    <>
      <TextField className="route-filter flex items-center gap-3" aria-label="Search by route code or stop"
        value={search} onChange={setSearch}>
        <Search size={20} />
        <Input placeholder="Search by route code or stop" />
        {search && <Button isIconOnly variant="ghost" aria-label="Clear search" onPress={() => setSearch("")}>
          <X size={18} />
        </Button>}
      </TextField>
      <p role="status" className="my-4 text-sm">
        {visible.length ? `${visible.length} of ${routes.length} routes` : "No matches. Try a different code or street name."}
      </p>
      {!!visible.length && <ul className="route-list">
        {visible.map(({ code, directions }) => {
          const stops = directions.find(({ label }) => label === "Outbound")?.stops;
          const open = code === expanded;
          return (
            <li key={code}>
              <button type="button" className="route-summary" aria-expanded={open}
                onClick={() => setExpanded(open ? "" : code)}>
                <span className="route-code">{code}</span>
                <span>{stops?.length ? `${stops[0]} → ${stops.at(-1)}` : "Stop list unavailable"}</span>
                <ChevronDown size={19} />
              </button>
              {open && <div className="route-stops">
                <div className="flex items-center justify-between gap-2 flex-wrap mb-4">
                  <strong>Unverified listing</strong>
                  <a href={`https://www.jtransit.app/routes/${encodeURIComponent(code)}`}
                    className="flex items-center gap-1" target="_blank" rel="noreferrer">
                    {code} on JTransit <ExternalLink size={14} />
                  </a>
                </div>
                {!directions.length && <p>JTransit provided no stop names for this code.</p>}
                <div className="grid gap-5 sm:grid-cols-2">
                  {directions.map(({ label, stops }) => (
                    <section key={label}>
                      <h2>{label} ({stops.length})</h2>
                      <ol className="list-decimal pl-7 mt-2">
                        {stops.map((stop, index) => (
                          <li key={index}>{query && matches(stop) ? <mark>{stop}</mark> : stop}</li>
                        ))}
                      </ol>
                    </section>
                  ))}
                </div>
              </div>}
            </li>
          );
        })}
      </ul>}
    </>
  );
}
