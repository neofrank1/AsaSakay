"use client";

import { Button, Spinner } from "@heroui/react";
import { Crosshair, MapPin, MapPinOff, Minus, MousePointerClick, Plus } from "lucide-react";
import type { Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { NearbyBoarding } from "@/lib/server/routes";
import type { Origin } from "./finder";

type MapLibrary = typeof import("maplibre-gl");
type LoadedMap = { map: MapLibreMap; lib: MapLibrary };
type Props = {
  origin: Origin | null;
  radius: number;
  selected?: NearbyBoarding;
  choosing: boolean;
  onPin: (point: Origin) => void;
  onCancel: () => void;
};

const mandaue: [number, number] = [123.937, 10.329];
const coordinates = (point: Origin): [number, number] => [point.longitude, point.latitude];

// Web Mercator bounds of the four Mandaue overview tiles at zoom 12.
const overview: StyleSpecification = {
  version: 8,
  sources: {
    overview: {
      type: "image", url: "/mandaue.webp",
      coordinates: [
        [123.837890625, 10.401377555], [124.013671875, 10.401377555],
        [124.013671875, 10.228437266], [123.837890625, 10.228437266],
      ],
    },
  },
  layers: [{ id: "overview", type: "raster", source: "overview" }],
};

function padding(map: MapLibreMap) {
  const { clientWidth, clientHeight } = map.getContainer();
  const side = clientWidth >= 800 ? 440 : 0;
  const inset = Math.min(70, clientHeight * 0.23, (clientWidth - side) * 0.15);
  return { left: side + inset, right: inset, top: inset, bottom: inset };
}

function marker({ map, lib }: LoadedMap, point: Origin, text: string, kind: string) {
  const element = document.createElement("div");
  element.className = `point ${kind}`;
  const label = document.createElement("span");
  label.textContent = text;
  element.append(label);
  return new lib.Marker({ element }).setLngLat(coordinates(point)).addTo(map);
}

function Direction({ view, origin, selected }: {
  view: LoadedMap; origin: Origin; selected: NearbyBoarding;
}) {
  const [status, setStatus] = useState<"loading" | "failed" | "ready">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const { map, lib } = view;
    map.resize();
    const controller = new AbortController();
    const stop = marker(view, selected, `${selected.routeCode} · Board at ${selected.pointName}`, "stop");
    const bounds = new lib.LngLatBounds().extend(coordinates(origin)).extend(coordinates(selected));
    map.fitBounds(bounds, { padding: padding(map), maxZoom: 16, duration: 0 });
    async function draw() {
      try {
        const response = await fetch(`/api/directions/${encodeURIComponent(selected.directionId)}`, {
          signal: controller.signal, cache: "no-store",
        });
        if (!response.ok) throw new Error();
        const path: GeoJSON.Feature<GeoJSON.LineString> = await response.json();
        if (controller.signal.aborted) return;
        map.addSource("direction", { type: "geojson", data: path });
        for (const [id, color, width] of [["outline", "#fff", 9], ["path", "#00796e", 5]] as const) {
          map.addLayer({
            id, type: "line", source: "direction", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": color, "line-width": width },
          });
        }
        for (const [lng, lat] of path.geometry.coordinates) bounds.extend([lng, lat]);
        map.fitBounds(bounds, { padding: padding(map), maxZoom: 16, duration: 350 });
        setStatus("ready");
      } catch {
        if (!controller.signal.aborted) setStatus("failed");
      }
    }
    draw();
    return () => {
      controller.abort();
      stop.remove();
      if (!map.style) return;
      if (map.getLayer("path")) map.removeLayer("path");
      if (map.getLayer("outline")) map.removeLayer("outline");
      if (map.getSource("direction")) map.removeSource("direction");
    };
  }, [view, origin, selected, attempt]);

  return (
    <div className="map-message" role="status">
      {status === "failed" ?
        <>Path unavailable <Button variant="ghost" onPress={() => {
          setStatus("loading");
          setAttempt(attempt + 1);
        }}>Retry path</Button></> :
        status === "loading" ? "Loading path…" :
          <><b className="route-code">{selected.routeCode}</b> To {selected.destination}</>}
    </div>
  );
}

type MapViewProps = Props & {
  offline: boolean;
  fallback: () => void;
  retry: () => void;
};

function MapView({ origin, radius, selected, choosing, onPin, onCancel, offline, fallback, retry }: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<LoadedMap>();
  const [error, setError] = useState(false);
  const pick = useEffectEvent((point: Origin) => {
    if (choosing || !origin) onPin(point);
  });
  const unavailable = useEffectEvent(() => {
    if (!offline) fallback();
    else setError(true);
  });

  useEffect(() => {
    let active = true;
    let instance: MapLibreMap | undefined;
    const timeout = window.setTimeout(() => unavailable(), 8000);
    async function load() {
      const lib = await import("maplibre-gl");
      if (!active || !container.current) return;
      const map = new lib.Map({
        container: container.current, style: offline ? overview : "https://tiles.openfreemap.org/styles/liberty",
        center: mandaue, zoom: 13, minZoom: offline ? 12 : 2, maxZoom: offline ? 15 : 19, dragRotate: false,
        attributionControl: offline ? {
          customAttribution: '<a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://openmaptiles.org/">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        } : {},
        pitchWithRotate: false, renderWorldCopies: false,
      });
      instance = map;
      map.touchZoomRotate.disableRotation();
      map.on("click", ({ lngLat }) => pick({ latitude: lngLat.lat, longitude: lngLat.lng }));
      map.on("error", (event) => {
        if (active && (!map.isStyleLoaded() || ("sourceId" in event && event.sourceId === "openmaptiles"))) unavailable();
      });
      map.once("load", () => {
        clearTimeout(timeout);
        if (active) setView({ map, lib });
      });
    }
    load().catch(() => {
      clearTimeout(timeout);
      if (active) setError(true);
    });
    return () => {
      active = false;
      clearTimeout(timeout);
      instance?.remove();
    };
  }, [offline]);

  useEffect(() => {
    if (!view) return;
    const { map, lib } = view;
    map.resize();
    if (choosing) {
      map.jumpTo({ center: origin ? coordinates(origin) : mandaue });
      return;
    }
    if (!origin) {
      map.easeTo({ center: mandaue, zoom: 13, offset: [padding(map).left > 400 ? 210 : 0, 0], duration: 0 });
      return;
    }
    const point = marker(view, origin, "Start", "start");
    if (selected) return () => { point.remove(); };

    // Convert a ground radius to Mercator pixels, scaling continuously with zoom.
    const center = coordinates(origin);
    const units = lib.MercatorCoordinate.fromLngLat(center).meterInMercatorCoordinateUnits();
    const pixels = radius * units * 512;
    map.addSource("search", { type: "geojson", data: { type: "Point", coordinates: center } });
    map.addLayer({
      id: "radius", type: "circle", source: "search",
      paint: {
        "circle-color": "#2563eb", "circle-opacity": 0.11,
        "circle-stroke-color": "#2563eb", "circle-stroke-width": 2,
        "circle-radius": ["interpolate", ["exponential", 2], ["zoom"], 0, pixels, 20, pixels * 2 ** 20],
      },
    });
    map.fitBounds(lib.LngLatBounds.fromLngLat(new lib.LngLat(...center), radius * 1.2), {
      padding: padding(map), maxZoom: 17, duration: 300,
    });
    return () => {
      point.remove();
      if (!map.style) return;
      if (map.getLayer("radius")) map.removeLayer("radius");
      if (map.getSource("search")) map.removeSource("search");
    };
  }, [view, origin, radius, selected, choosing]);

  const map = view?.map;
  return (
    <>
      <div ref={container} className="map-canvas" />
      {error && !map && (
        <div className="static-overview">
          <button type="button" disabled={!!origin && !choosing}
            aria-label="Choose a starting point on the Mandaue overview"
            onClick={(event) => {
              if (event.detail === 0) return onPin({ longitude: mandaue[0], latitude: mandaue[1] });
              // Invert the overview's Web Mercator tile coordinates for a manual tap.
              const box = event.currentTarget.getBoundingClientRect();
              const x = 3457 + 2 * (event.clientX - box.left) / box.width;
              const y = 1929 + 2 * (event.clientY - box.top) / box.height;
              const latitude = Math.atan(Math.sinh(Math.PI * (1 - y / 2048))) * 180 / Math.PI;
              onPin({ longitude: x / 4096 * 360 - 180, latitude });
            }} />
          <small>
            <a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://openmaptiles.org/">OpenMapTiles</a>
            {" "}© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
          </small>
        </div>
      )}
      {map && (
        <div className="tools">
          <div>
            <Button isIconOnly variant="ghost" aria-label="Zoom in" onPress={() => map.zoomIn()}><Plus /></Button>
            <Button isIconOnly variant="ghost" aria-label="Zoom out" onPress={() => map.zoomOut()}><Minus /></Button>
          </div>
          <Button isIconOnly variant="ghost" aria-label="Recenter map" onPress={() => {
            map.easeTo({ center: origin ? coordinates(origin) : mandaue, zoom: origin ? 16 : 13,
              offset: [!choosing && padding(map).left > 400 ? 210 : 0, 0] });
          }}><Crosshair /></Button>
        </div>
      )}
      {choosing && (
        <>
          {map && <MapPin className="center-pin" size={44} fill="#ffad32" />}
          <div className="choose-bar">
            <h2>{error ? "Tap a starting point on the overview" : "Tap a point or move the map under the pin"}</h2>
            <div className="flex gap-2">
              <Button className="secondary" onPress={onCancel}>Cancel</Button>
              {!error && <Button className="primary" isDisabled={!map} onPress={() => {
                if (!map) return;
                const { lng, lat } = map.getCenter();
                onPin({ latitude: lat, longitude: lng });
              }}>Use map center</Button>}
            </div>
          </div>
        </>
      )}
      {offline && !error && (
        <div className="map-error overview-note" role="status">
          Overview only <Button variant="ghost" onPress={retry}>Retry details</Button>
        </div>
      )}
      {error ? (
        <div className="map-error" role="alert">
          <MapPinOff size={18} /> Interactive map unavailable
          <Button variant="ghost" onPress={retry}>Retry map</Button>
        </div>
      ) : !map ? (
        <p className="map-message" role="status"><Spinner size="sm" /> Loading map…</p>
      ) : !origin && !choosing ? (
        <p className="map-message hint"><MousePointerClick size={17} /> Select a starting point on the map</p>
      ) : null}
      {view && origin && selected && !choosing && (
        <Direction key={JSON.stringify([selected.directionId, selected.pointId])}
          view={view} origin={origin} selected={selected} />
      )}
    </>
  );
}

export function RouteMap(props: Props) {
  const [attempt, setAttempt] = useState(0);
  const [offline, setOffline] = useState(false);
  return (
    <section aria-label="Route map" className="map-area">
      <MapView {...props} key={`${attempt}-${offline}`} offline={offline} fallback={() => setOffline(true)}
        retry={() => { setOffline(false); setAttempt(attempt + 1); }} />
    </section>
  );
}
