"use client";

import { Button, Input, TextField } from "@heroui/react";
import { ChevronDown, Search, X } from "lucide-react";
import { CatalogMap } from "./catalog-map";
import { useMemo, useRef, useState } from "react";

type Listing = { code: string; name: string; directions: { label: string; stops: string[] }[] };

function normalize(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

export function RouteList({ routes }: { routes: Listing[] }) {
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState("");
  const query = normalize(search.trim());
  const list = useRef<HTMLDivElement>(null);
  const visible = useMemo(() => {
    const includes = (text: string) => normalize(text).includes(query);
    return routes.filter(({ code, name, directions }) =>
      includes(code) || includes(name) || directions.some(({ label, stops }) => includes(label) || stops.some(includes)));
  }, [query, routes]);
  const codes = useMemo(() => visible.map(({ code }) => code), [visible]);
  function filter(value: string) {
    setSearch(value);
    setExpanded("");
    list.current?.scrollTo(0, 0);
  }
  function select(code: string) {
    setExpanded(code);
    if (code) requestAnimationFrame(() => {
      list.current?.querySelector('[aria-expanded="true"]')?.scrollIntoView({ block: "start" });
    });
  }

  return (
    <>
      <CatalogMap codes={codes} selected={expanded} select={select} />
      <section className="catalog-panel">
        <h1>Cebu jeepney routes</h1>
        <p className="intro">Select a route to see its path. Confirm service and boarding locations locally before riding.</p>
        <TextField className="route-filter flex items-center gap-3" aria-label="Search by route code or stop"
          value={search} onChange={filter}>
          <Search size={20} />
          <Input placeholder="Search by route code or stop" />
          {search && <Button isIconOnly variant="ghost" aria-label="Clear search" onPress={() => filter("")}>
            <X size={18} />
          </Button>}
        </TextField>
        <p role="status" className="my-2 text-sm">
          {visible.length ? `${visible.length} of ${routes.length} routes` : "No matches. Try a different code or street name."}
        </p>
        <div className="catalog-scroll" ref={list}>
          {!!visible.length && <ul className="route-list">
            {visible.map(({ code, name, directions }) => {
              const open = code === expanded;
              return (
                <li key={code}>
                  <button type="button" className="route-summary" aria-expanded={open}
                    onClick={() => select(open ? "" : code)}>
                    <span className="route-code">{code}</span>
                    <span>{directions[0]?.label ?? name}</span>
                    <ChevronDown size={19} />
                  </button>
                  {open && <div className="route-stops">
                    <p className="mb-3">{directions.length ? "OpenStreetMap · Unverified stops" : "Lugar.ph · Path only. No boarding points supplied."}</p>
                    <div className="grid gap-5">
                      {directions.map(({ label, stops }, i) => (
                        <section key={i}>
                          <h2>{label} ({stops.length})</h2>
                          {!stops.length && <p>No mapped boarding points.</p>}
                          <ol className="list-decimal pl-7 mt-2">
                            {stops.map((stop, index) => (
                              <li key={index}>{query && normalize(stop).includes(query) ? <mark>{stop}</mark> : stop}</li>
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
          <footer className="my-4 text-xs">
            <a href="https://github.com/lugarph/lugar-ph-routes">Lugar.ph</a> · DOTC Cebu archive ·
            {" "}<a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> ·
            {" "}<a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a>
          </footer>
        </div>
      </section>
    </>
  );
}
