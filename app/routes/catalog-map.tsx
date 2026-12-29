"use client";

import { Button, Spinner } from "@heroui/react";
import { Maximize, TriangleAlert, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useBaseMap } from "@/app/components/use-base-map";
import type { Coordinate } from "@/lib/direction";

type Network = {
  verified: false;
  paths: { code: string; coordinates: Coordinate[] }[];
  stops: { name: string; codes: string[]; coordinates: Coordinate }[];
};

type Props = { codes: string[]; selected: string; select: (code: string) => void };

const colors = ["#007367", "#2c60bd", "#8449af", "#ae462c", "#086681"];

export function CatalogMap(props: Props) {
  const [data, setData] = useState<Network>();
  const [failed, setFailed] = useState(false);
  const [offline, setOffline] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/routes/paths", { signal: controller.signal });
        if (!response.ok) throw new Error();
        const network: Network = await response.json();
        if (!controller.signal.aborted) setData(network);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    load();
    return () => controller.abort();
  }, [attempt]);

  return (
    <section className="catalog-map" aria-label="Unverified jeepney map">
      {failed ? <div role="alert">Paths unavailable. <Button onPress={() => {
        setFailed(false);
        setAttempt(attempt + 1);
      }}>Retry</Button></div> : data ?
        <NetworkMap {...props} key={String(offline)} data={data} offline={offline}
          fallback={() => setOffline(true)} /> :
        <Spinner aria-label="Loading route paths" />}
    </section>
  );
}

function NetworkMap({ codes, selected, select, data, offline, fallback }: Props & {
  data: Network; offline: boolean; fallback: () => void;
}) {
  const [reset, setReset] = useState(0);
  const [place, setPlace] = useState<{ title: string; codes: string[]; selected: string }>();
  const { container, view, error } = useBaseMap(offline, fallback, (location, map) => {
    if (!map.getLayer("platforms")) return;
    const { x, y } = map.project(location);
    const hits = map.queryRenderedFeatures([[x - 6, y - 6], [x + 6, y + 6]], {
      layers: ["platforms", "lines"],
    });
    const point = hits.find((hit) => hit.layer.id === "platforms");
    setPlace(point ? { title: point.properties.title, codes, selected } : undefined);
    if (!point && hits.length) select(hits[0].properties.code);
  });

  const network = useMemo(() => {
    const visible = new Set(selected ? [selected] : codes);
    return {
      paths: data.paths.filter((path) => visible.has(path.code)),
      stops: data.stops.flatMap((stop) => {
        const matches = stop.codes.filter((code) => visible.has(code));
        return matches.length ? [{ ...stop, title: stop.name + " · " + matches.join(", ") }] : [];
      }),
    };
  }, [data, codes, selected]);

  const currentPlace = place?.codes === codes && place.selected === selected ? place.title : "";

  useEffect(() => {
    if (!view) return;
    const { map, lib } = view;
    if (offline) map.setMinZoom(8);
    const bounds = new lib.LngLatBounds();
    const features: GeoJSON.Feature[] = network.paths.map(({ code, coordinates }) => {
      for (const point of coordinates) bounds.extend(point);
      const color = colors[codes.indexOf(code) % colors.length];
      return { type: "Feature", properties: { code, color }, geometry: { type: "LineString", coordinates } };
    });
    for (const { title, coordinates } of network.stops) {
      bounds.extend(coordinates);
      features.push({ type: "Feature", properties: { title }, geometry: { type: "Point", coordinates } });
    }
    map.addSource("catalog", { type: "geojson", data: { type: "FeatureCollection", features } });
    for (const [id, color, width] of [["casing", "#ffffff", 7], ["lines", "#007367", 4]] as const) {
      map.addLayer({
        id, source: "catalog", type: "line", filter: ["==", "$type", "LineString"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": id === "lines" && !selected ? ["get", "color"] : color,
          "line-width": selected ? width : width - 1, "line-opacity": 0.92,
        },
      });
    }
    map.addLayer({
      id: "platforms", source: "catalog", type: "circle", filter: ["==", "$type", "Point"],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3, 15, 7],
        "circle-color": "#ffb037", "circle-stroke-color": "#23373b", "circle-stroke-width": 1.5,
      },
    });
    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, { duration: 0, maxZoom: 16, padding: { top: 58, bottom: 50, left: 26, right: 58 } });
    }
    const controls = new lib.NavigationControl({ showCompass: false });
    map.addControl(controls);
    return () => {
      if (!map.style) return;
      map.removeControl(controls);
      for (const id of ["platforms", "lines", "casing"]) map.removeLayer(id);
      map.removeSource("catalog");
    };
  }, [view, network, offline, selected, reset, codes]);

  return (
    <>
      <div className="map-canvas" ref={container} />
      <div className="network-label">
        <TriangleAlert size={16} /> Unverified · {selected || `${codes.length} routes`}
        {selected && <Button isIconOnly variant="ghost" aria-label="Clear route selection"
          onPress={() => { setPlace(undefined); select(""); }}><X size={16} /></Button>}
      </div>
      {error ? <p className="network-key">Interactive map unavailable. Browse the route list below.</p> :
        !view ? <Spinner aria-label="Loading map" /> :
          <>
            <Button className="fit-network" isIconOnly aria-label="Fit routes on map"
              onPress={() => { setReset(reset + 1); setPlace(undefined); }}><Maximize size={17} /></Button>
            <div className="network-key" role="status">
              {currentPlace ? <button type="button" onClick={() => setPlace(undefined)}>{currentPlace} ×</button> :
                network.paths.length === 0 ? "No matching routes" :
                  network.stops.length ? <><span /> {network.stops.length} mapped stops · Tap for names</> :
                    "Path only · No mapped stops"}
            </div>
          </>}
    </>
  );
}
