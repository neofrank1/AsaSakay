import type { Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Coordinate } from "@/lib/direction";

type MapLibrary = typeof import("maplibre-gl");
export type LoadedMap = { map: MapLibreMap; lib: MapLibrary };

export const mandaue: Coordinate = [123.937, 10.329];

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

export function useBaseMap(offline: boolean, fallback: () => void, onClick: (point: Coordinate, map: MapLibreMap) => void) {
  const container = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<LoadedMap>();
  const [error, setError] = useState(false);
  const pick = useEffectEvent(onClick);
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
      map.on("click", ({ lngLat }) => pick([lngLat.lng, lngLat.lat], map));
      map.on("error", (event) => {
        if (active && (!map.isStyleLoaded() || ("sourceId" in event && event.sourceId === "openmaptiles"))) unavailable();
      });
      map.once("load", () => {
        clearTimeout(timeout);
        // A slow overview can finish after its fallback timeout. Restore
        // the interactive controls when the map becomes usable.
        if (active) {
          setError(false);
          setView({ map, lib });
        }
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

  return { container, view, error };
}
