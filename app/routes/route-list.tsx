"use client";

import { Button, Input, TextField } from "@heroui/react";
import { ChevronDown, Search, X } from "lucide-react";
import { useState } from "react";

type Listing = { code: string; name: string; directions: { label: string; stops: string[] }[] };

function normalize(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

export function RouteList({ routes }: { routes: Listing[] }) {
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState("");
  const query = normalize(search.trim());
  const matches = (name: string) => normalize(name).includes(query);
  const visible = routes.filter(({ code, name, directions }) =>
    matches(code) || matches(name) || directions.some(({ label, stops }) => matches(label) || stops.some(matches)));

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
        {visible.map(({ code, name, directions }) => {
          const open = code === expanded;
          return (
            <li key={code}>
              <button type="button" className="route-summary" aria-expanded={open}
                onClick={() => setExpanded(open ? "" : code)}>
                <span className="route-code">{code}</span>
                <span>{directions[0]?.label ?? name}</span>
                <ChevronDown size={19} />
              </button>
              {open && <div className="route-stops">
                <p className="mb-3">{directions.length ? "OpenStreetMap · Unverified stops" : "Lugar.ph · Path only. No boarding points supplied."}</p>
                <div className="grid gap-5 sm:grid-cols-2">
                  {directions.map(({ label, stops }, i) => (
                    <section key={i}>
                      <h2>{label} ({stops.length})</h2>
                      {!stops.length && <p>No mapped boarding points.</p>}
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
