"use client";

import { Button, Label, ListBox, Select, Spinner, ToggleButton, ToggleButtonGroup } from "@heroui/react";
import { ArrowLeft, ChevronRight, LocateFixed, MapPin, MapPinned, Radius, ShieldCheck, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { NearbyBoarding, SearchScope } from "@/lib/server/routes";
import { nearbySuggestions } from "@/lib/route-suggestions";
import type { Network, RouteSuggestion } from "@/lib/route-suggestions";
import { groupBoardings } from "@/lib/boarding-options";
import { RouteMap } from "./route-map";
import { mandaue } from "./use-base-map";

export type Origin = { latitude: number; longitude: number };
type Start = Origin & { source: "GPS" | "Pin" };
const radii = [100, 300, 500, 1000, 2000];

function distance(meters: number) {
  return meters >= 1000 ? `${Number((meters / 1000).toFixed(1))} km` : `${Math.round(meters)} m`;
}

function resultId(option: NearbyBoarding) {
  return JSON.stringify([option.directionId, option.pointId]);
}

export function Finder({ scope }: { scope: SearchScope }) {
  const preview = scope === "preview";
  const testing = scope !== "public";
  const [origin, setOrigin] = useState<Start | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [locating, setLocating] = useState(false);
  const [warning, setWarning] = useState("");
  const [radius, setRadius] = useState(300);
  const [results, setResults] = useState<NearbyBoarding[] | "loading" | "failed">("loading");
  const [suggestions, setSuggestions] = useState<RouteSuggestion[] | "loading" | "failed">([]);
  const [destination, setDestination] = useState("");
  const [selection, setSelection] = useState("");
  const [attempt, setAttempt] = useState(0);
  const locationRequest = useRef(0);

  const options = Array.isArray(results) ? results : [];
  const destinations = [...new Set(options.map((row) => row.destination))].sort();
  const groups = groupBoardings(options, destination);
  const suggested = Array.isArray(suggestions) && !destination
    ? suggestions.filter((row) => !options.some((option) => option.routeCode === row.routeCode)) : [];
  const selected = options.find((row) => resultId(row) === selection) ??
    suggested.find((row) => row.routeCode === selection);

  useEffect(() => {
    if (!origin) return;
    const controller = new AbortController();
    const { latitude, longitude } = origin;
    async function search() {
      try {
        const response = await fetch(preview ? "/api/admin/preview" : "/api/routes/nearby", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ latitude, longitude, radius }),
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const rows: NearbyBoarding[] = await response.json();
        if (!controller.signal.aborted) setResults(rows);
      } catch {
        if (!controller.signal.aborted) setResults("failed");
      }
    }
    async function suggest() {
      try {
        const response = await fetch("/routes/paths", { signal: controller.signal });
        if (!response.ok) throw new Error();
        const network: Network = await response.json();
        if (!controller.signal.aborted) {
          setSuggestions(nearbySuggestions(network, [longitude, latitude], radius));
        }
      } catch {
        if (!controller.signal.aborted) setSuggestions("failed");
      }
    }
    search();
    if (!testing && origin.source === "Pin") suggest();
    return () => controller.abort();
  }, [origin, radius, attempt, preview, testing]);

  function newSearch(start: Start | null, meters: number) {
    locationRequest.current++;
    setChoosing(false);
    setLocating(false);
    setWarning("");
    setSelection("");
    setDestination("");
    setResults("loading");
    setSuggestions(!testing && start?.source === "Pin" ? "loading" : []);
    setOrigin(start);
    setRadius(meters);
    setAttempt((value) => value + 1);
  }

  function locate() {
    const current = ++locationRequest.current;
    setWarning("");
    function fail() {
      if (locationRequest.current !== current) return;
      setLocating(false);
      setWarning("Location unavailable. Choose a point on the map or try again.");
    }
    if (!navigator.geolocation) return fail();
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (locationRequest.current !== current) return;
      newSearch({ latitude: coords.latitude, longitude: coords.longitude, source: "GPS" }, radius);
    }, fail, { enableHighAccuracy: true, timeout: 10000 });
  }

  function choose() {
    locationRequest.current++;
    setLocating(false);
    setWarning("");
    setChoosing(true);
  }

  const pinSearch = !testing && origin?.source === "Pin";
  const wider = radii.find((meters) => meters > radius);
  return (
    <main className={`finder${choosing ? " choosing" : ""}`}>
      <RouteMap origin={origin} radius={radius} selected={selected} choosing={choosing} scope={scope}
        onPin={(point) => newSearch({ ...point, source: "Pin" }, radius)}
        onCancel={() => setChoosing(false)} />
      {!choosing && (
        <section className={`panel${origin ? " searching" : ""}${pinSearch ? " pin-search" : ""}`} aria-label="Jeepney finder">
          {!origin && <div aria-hidden="true" className="illustration" />}
          <div className="panel-body">
            {origin ? (
              <>
                <Button className="back" aria-label="Change starting point" variant="ghost" onPress={() => newSearch(null, radius)}>
                  <ArrowLeft size={17} /> <span>Change starting point</span>
                </Button>
                <h1>{preview ? "Nearby test results" : "Nearby jeepneys"}</h1>
                <Button variant="ghost" className="origin" onPress={choose}>
                  <MapPin size={17} /> <span className="source-name">{origin.source === "GPS" ? "My location" : "Dropped pin"}</span>
                  <span>Move pin</span>
                </Button>
              </>
            ) : (
              <>
                <h1>{preview ? "Test recommendations" : "Find a jeepney"}</h1>
                <p className="intro">{testing
                  ? "Drop a pin to test unverified stops, or try a sample pin near Guizo."
                  : "Set your starting point to see nearby routes and where to board."}</p>
                <div className="actions grid gap-2.5">
                  <Button className="primary" onPress={locate} isDisabled={locating}>
                    {locating ? <><Spinner size="sm" /> Finding your location…</> :
                      <><LocateFixed size={20} /> Use my location</>}
                  </Button>
                  <Button className="secondary" variant="outline" onPress={choose}>
                    <MapPin size={20} /> Choose on map
                  </Button>
                  {!testing && <Link className="route-nav flex items-center justify-center gap-2" href="/routes" prefetch={false}>
                    <MapPinned size={17} /> Explore unverified route map
                  </Link>}
                  {testing && <Button variant="ghost" onPress={() =>
                    newSearch({ longitude: mandaue[0], latitude: mandaue[1], source: "Pin" }, radius)}>
                    <MapPinned size={18} /> Use Guizo test pin
                  </Button>}
                </div>
                {warning && <p className="warning" role="alert">{warning}</p>}
              </>
            )}
            <div className="radius">
              <h2 className="flex items-center gap-2"><Radius size={17} /> Search radius</h2>
              <ToggleButtonGroup aria-label="Search radius" disallowEmptySelection selectionMode="single"
                className="distances" selectedKeys={[String(radius)]}
                onSelectionChange={(keys) => newSearch(origin, Number([...keys][0]))}>
                {radii.map((meters) => (
                  <ToggleButton key={meters} id={String(meters)}>{distance(meters)}</ToggleButton>
                ))}
              </ToggleButtonGroup>
            </div>
            {!origin ? (
              <p className="privacy flex items-center justify-center gap-1.5">
                <ShieldCheck size={16} /> Your location isn’t stored
              </p>
            ) : (
              <div className="results">
                {results === "loading" ? (
                  <p role="status" className="flex items-center justify-center gap-2"><Spinner size="sm" /> Finding nearby stops…</p>
                ) : results === "failed" ? (
                  <div role="alert">
                    <p>We couldn’t load nearby stops. Check your connection and try again.</p>
                    <Button className="secondary" onPress={() => newSearch(origin, radius)}>Retry search</Button>
                  </div>
                ) : !options.length && (suggested.length > 0 || suggestions === "loading") ? (
                  <p className="text-sm" role="status">No verified stops within {distance(radius)}.</p>
                ) : !options.length ? (
                  <div role="status">
                    <MapPinned size={29} className="mx-auto mb-2" />
                    <h2>No {testing ? "test" : "verified"} stops within {distance(radius)}</h2>
                    <p>{testing ? "Only directions with saved boarding points can appear here."
                      : "Coverage is limited to verified boarding points in the Mandaue pilot."}</p>
                    {wider && <Button className="primary" onPress={() => newSearch(origin, wider)}>
                      Widen to {distance(wider)}
                    </Button>}
                    <Button className="secondary" onPress={choose}>Move starting point</Button>
                    <Link className="block mt-3 text-sm underline" href={preview ? "/admin" : "/routes"} prefetch={false}>
                      {preview ? "Edit route inventory" : "Explore unverified route map"}
                    </Link>
                  </div>
                ) : (
                  <>
                    {!testing && <h2 className="mb-2">Verified boarding points</h2>}
                    <Select className="destinations" value={destination || null} placeholder="All destinations"
                      onChange={(value) => { setDestination(String(value ?? "")); setSelection(""); }}>
                      <Label>Destination</Label>
                      <Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
                      <Select.Popover>
                        <ListBox>
                          <ListBox.Item id="" textValue="All destinations">All destinations</ListBox.Item>
                          {destinations.map((name) => <ListBox.Item key={name} id={name} textValue={name}>{name}</ListBox.Item>)}
                        </ListBox>
                      </Select.Popover>
                    </Select>
                    <p className="count" role="status">{groups.length} {groups.length === 1 ? "route" : "routes"} · Nearest first</p>
                    <ul className="grid gap-3">
                      {groups.map((group) => {
                        const row = group.find((option) => option === selected) ?? group[0];
                        const others = group.filter((option) => option !== row);
                        return (
                          <li key={row.routeCode}>
                            <Button className="result" variant="outline" aria-pressed={row === selected}
                              onPress={() => setSelection(row === selected ? "" : resultId(row))}>
                              <span className="route-code">{row.routeCode}</span>
                              <span className="details">
                                <strong>To {row.destination}</strong>
                                <span>{row.routeName} · {row.directionLabel}</span>
                                <span>{row.pointName} · {row.boardingSide}</span>
                                <b>{distance(row.distanceMeters)} straight line</b>
                              </span>
                              <ChevronRight size={17} />
                            </Button>
                            {!!others.length && <details className="other-stops">
                              <summary>Other boarding options ({others.length})</summary>
                              {others.map((option) => (
                                <Button key={resultId(option)} variant="ghost" onPress={() => setSelection(resultId(option))}>
                                  <span className="details">
                                    <strong>To {option.destination} · {distance(option.distanceMeters)}</strong>
                                    <span>{option.directionLabel}</span>
                                    <span>{option.pointName} · {option.boardingSide}</span>
                                  </span>
                                </Button>
                              ))}
                            </details>}
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
                {results !== "loading" && !destination && (
                  suggestions === "loading" ? <p role="status">Checking mapped routes…</p> :
                  suggestions === "failed" ? (
                    <p className="warning" role="alert">
                      Unverified suggestions unavailable.{" "}
                      <Button variant="ghost" onPress={() => newSearch(origin, radius)}>Retry</Button>
                    </p>
                  ) : !!suggested.length && (
                    <section className="suggestions" aria-label="Unverified suggestions">
                      <div className="suggestion-warning">
                        <TriangleAlert size={19} aria-hidden="true" />
                        <div>
                          <h2>Unverified suggestions</h2>
                          <p>Routes and stops may have changed. Confirm service and where to board locally.</p>
                        </div>
                      </div>
                      <p className="count" role="status">
                        {suggested.length} {suggested.length === 1 ? "route" : "routes"} · Nearest first
                      </p>
                      <ul className="grid gap-3">
                        {suggested.map((row) => (
                          <li key={row.routeCode}>
                            <Button className="result" variant="outline" aria-pressed={row === selected}
                              onPress={() => setSelection(row === selected ? "" : row.routeCode)}>
                              <span className="route-code">{row.routeCode}</span>
                              <span className="details">
                                <span className="unverified-tag">Unverified · {row.stop ? "Mapped stop" : "Path only"}</span>
                                <strong>{row.stop?.name ?? row.name}</strong>
                                <span>{row.stop ? row.name : "Boarding here is unconfirmed."}</span>
                                <b>{distance(row.distanceMeters)} to {row.stop ? "stop" : "route path"} · Straight line</b>
                              </span>
                              <ChevronRight size={17} />
                            </Button>
                          </li>
                        ))}
                      </ul>
                      <Link className="block mt-3 text-sm underline" href="/routes" prefetch={false}>
                        Explore unverified route map
                      </Link>
                    </section>
                  )
                )}
              </div>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
