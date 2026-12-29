"use client";

import { Button, Spinner } from "@heroui/react";
import { Crosshair, MapPin, MapPinOff, Minus, MousePointerClick, Plus } from "lucide-react";
import type { Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useState } from "react";
import type { RouteSuggestion } from "@/lib/route-suggestions";
import type { SearchScope } from "@/lib/server/routes";
import { mandaue, useBaseMap } from "./use-base-map";
import type { LoadedMap } from "./use-base-map";
import type { Boarding, Origin } from "./finder";

type Props = {
  scope: SearchScope;
  origin: Origin | null;
  radius: number;
  selected?: Boarding | RouteSuggestion;
  target: Origin | null;
  choosing: "start" | "end" | null;
  onPin: (point: Origin) => void;
  onCancel: () => void;
};

const coordinates = (point: Origin): [number, number] => [point.longitude, point.latitude];

function padding(map: MapLibreMap) {
  const { clientWidth, clientHeight } = map.getContainer();
  const side = clientWidth >= 800 ? 440 : 0;
  const inset = Math.min(70, clientHeight * 0.23, (clientWidth - side) * 0.15);
  // Keep marker labels above the mobile attribution strip and bottom sheet.
  const bottom = side ? inset : Math.min(100, clientHeight * 0.31);
  return { left: side + inset, right: inset, top: inset, bottom };
}

function marker({ map, lib }: LoadedMap, point: Origin, text: string, kind: string) {
  const element = document.createElement("div");
  element.className = `point ${kind}`;
  const label = document.createElement("span");
  label.textContent = text;
  element.append(label);
  return new lib.Marker({ element }).setLngLat(coordinates(point)).addTo(map);
}

function Direction({ view, origin, target, selected, scope }: {
  view: LoadedMap; origin: Origin; target: Origin | null; selected: Boarding | RouteSuggestion; scope: SearchScope;
}) {
  const [status, setStatus] = useState<"loading" | "failed" | "ready">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const { map, lib } = view;
    map.resize();
    const controller = new AbortController();
    const bounds = new lib.LngLatBounds().extend(coordinates(origin));
    if (target) bounds.extend(coordinates(target));
    let stop: ReturnType<typeof marker> | undefined;
    if ("verified" in selected) {
      if (selected.stop) {
        const [longitude, latitude] = selected.stop.coordinates;
        bounds.extend(selected.stop.coordinates);
        stop = marker(view, { longitude, latitude }, `Unverified · ${selected.stop.name}`, "stop");
      }
    } else {
      stop = marker(view, selected, `${selected.routeCode} · ${scope !== "public" ? "Test stop" : "Board at"} ${selected.pointName}`, "stop");
      bounds.extend(coordinates(selected));
      map.fitBounds(bounds, { padding: padding(map), maxZoom: 16, duration: 0 });
    }
    async function draw() {
      try {
        let paths: GeoJSON.Position[][];
        if (selected.trip) {
          paths = [selected.trip.path];
        } else if ("verified" in selected) {
          paths = selected.paths;
        } else {
          const id = encodeURIComponent(selected.directionId);
          const response = await fetch(scope === "preview" ? `/api/admin/preview?directionId=${id}` : `/api/directions/${id}`, {
            signal: controller.signal, cache: "no-store",
          });
          if (!response.ok) throw new Error();
          const feature: GeoJSON.Feature<GeoJSON.LineString> = await response.json();
          if (controller.signal.aborted) return;
          paths = [feature.geometry.coordinates];
        }
        const path: GeoJSON.MultiLineString = { type: "MultiLineString", coordinates: paths };
        map.addSource("direction", { type: "geojson", data: path });
        for (const [id, color, width] of [["outline", "#fff", 9], ["path", "#00796e", 5]] as const) {
          map.addLayer({
            id, type: "line", source: "direction", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": color, "line-width": width },
          });
        }
        for (const line of paths) {
          for (const [lng, lat] of line) bounds.extend([lng, lat]);
        }
        map.fitBounds(bounds, { padding: padding(map), maxZoom: 16, duration: 350 });
        setStatus("ready");
      } catch {
        if (!controller.signal.aborted) setStatus("failed");
      }
    }
    draw();
    return () => {
      controller.abort();
      stop?.remove();
      if (!map.style) return;
      if (map.getLayer("path")) map.removeLayer("path");
      if (map.getLayer("outline")) map.removeLayer("outline");
      if (map.getSource("direction")) map.removeSource("direction");
    };
  }, [view, origin, target, selected, attempt, scope]);

  return (
    <div className={"verified" in selected ? "map-message unverified-path" : "map-message"} role="status">
      {status === "failed" ?
        <>Path unavailable <Button variant="ghost" onPress={() => {
          setStatus("loading");
          setAttempt(attempt + 1);
        }}>Retry path</Button></> :
        status === "loading" ? "Loading path…" :
          <><b className="route-code">{selected.routeCode}</b>
            {"verified" in selected ? "Unverified route" : `To ${selected.destination}`}</>}
    </div>
  );
}

type MapViewProps = Props & {
  offline: boolean;
  fallback: () => void;
  retry: () => void;
};

function MapView({ origin, target, radius, selected, choosing, onPin, onCancel, offline, fallback, retry, scope }: MapViewProps) {
  const { container, view, error } = useBaseMap(offline, fallback, ([longitude, latitude]) => {
    if (choosing || !origin) onPin({ latitude, longitude });
  });

  useEffect(() => {
    if (!view || !target || choosing === "end") return;
    const finish = marker(view, target, "Destination", "finish");
    return () => { finish.remove(); };
  }, [view, target, choosing]);

  useEffect(() => {
    if (!view) return;
    const { map, lib } = view;
    map.resize();
    if (choosing) {
      if (choosing === "end" && origin) {
        const start = marker(view, origin, "Start", "start");
        map.jumpTo({ center: coordinates(target ?? origin), zoom: 13 });
        return () => { start.remove(); };
      }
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
    map.addSource("search", { type: "geojson", data: {
      type: "MultiPoint", coordinates: target ? [center, coordinates(target)] : [center],
    } });
    map.addLayer({
      id: "radius", type: "circle", source: "search",
      paint: {
        "circle-color": "#2563eb", "circle-opacity": 0.11,
        "circle-stroke-color": "#2563eb", "circle-stroke-width": 2,
        "circle-radius": ["interpolate", ["exponential", 2], ["zoom"], 0, pixels, 20, pixels * 2 ** 20],
      },
    });
    const bounds = lib.LngLatBounds.fromLngLat(new lib.LngLat(...center), radius * 1.2);
    if (target) bounds.extend(lib.LngLatBounds.fromLngLat(new lib.LngLat(...coordinates(target)), radius * 1.2));
    map.fitBounds(bounds, {
      padding: padding(map), maxZoom: 17, duration: 300,
    });
    return () => {
      point.remove();
      if (!map.style) return;
      if (map.getLayer("radius")) map.removeLayer("radius");
      if (map.getSource("search")) map.removeSource("search");
    };
  }, [view, origin, target, radius, selected, choosing]);

  const map = view?.map;
  return (
    <>
      <div ref={container} className="map-canvas" />
      {error && !map && (
        <div className="static-overview">
          <button type="button" disabled={!!origin && !choosing}
            aria-label={choosing === "end" ? "Choose a destination on the Mandaue overview" : "Choose a starting point on the Mandaue overview"}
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
            <h2>{choosing === "end" ? "Tap your destination on the map" :
              error ? "Tap a starting point on the overview" : "Tap a point or move the map under the pin"}</h2>
            <div className="flex gap-2">
              <Button className="secondary" onPress={onCancel}>Cancel</Button>
              {!error && <Button className="primary" isDisabled={!map} onPress={() => {
                if (!map) return;
                const { lng, lat } = map.getCenter();
                onPin({ latitude: lat, longitude: lng });
              }}>{choosing === "end" ? "Set destination" : "Use map center"}</Button>}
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
        <Direction key={"verified" in selected ? selected.routeCode : JSON.stringify([selected.directionId, selected.pointId])}
          view={view} origin={origin} target={target} selected={selected} scope={scope} />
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
