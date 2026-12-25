import { Button } from "@heroui/react";
import { Maximize, Minus, Plus } from "lucide-react";
import type { GeoJSONSource } from "maplibre-gl";
import { useEffect, useEffectEvent } from "react";
import { useBaseMap } from "@/app/components/use-base-map";
import type { LoadedMap } from "@/app/components/use-base-map";
import type { Coordinate, DirectionDraft } from "@/lib/direction";
import type { MapReference } from "./jtransit";

export type Mode = "path" | "stops" | "preview";

type Props = {
  draft: DirectionDraft;
  pin?: MapReference["pin"];
  mode: Mode;
  selected: number;
  offline: boolean;
  fallback: () => void;
  add: (point: Coordinate) => void;
  select: (index: number) => void;
  move: (index: number, point: Coordinate) => void;
};

function fit({ map, lib }: LoadedMap, { vertices, stops }: DirectionDraft, pin?: MapReference["pin"]) {
  map.resize();
  const bounds = new lib.LngLatBounds();
  if (pin) bounds.extend([pin.lng, pin.lat]);
  vertices.forEach((point) => bounds.extend(point));
  stops.forEach(({ point }) => bounds.extend(point));
  // Leave space for endpoint labels, the zoom controls and map attribution.
  if (!bounds.isEmpty()) map.fitBounds(bounds, {
    padding: { left: 40, top: 64, right: 88, bottom: 86 }, maxZoom: 16, duration: 0,
  });
}

export function DirectionMap({ draft, pin, mode, selected, offline, fallback, add, select, move }: Props) {
  const { container, view, error } = useBaseMap(offline, fallback, add);
  const { vertices, stops } = draft;
  const fitDraft = useEffectEvent((loaded: LoadedMap) => fit(loaded, draft, pin));
  const selectMarker = useEffectEvent(select);
  const moveMarker = useEffectEvent(move);

  useEffect(() => {
    if (!view || !pin) return;
    const element = document.createElement("span");
    element.className = "edit-pin planner";
    element.textContent = "Planner";
    element.setAttribute("aria-label", `Planner pin · ${pin.name}`);
    const marker = new view.lib.Marker({ element, anchor: "bottom-left" }).setLngLat([pin.lng, pin.lat]).addTo(view.map);
    return () => { marker.remove(); };
  }, [view, pin]);

  useEffect(() => {
    if (!view) return;
    const { map } = view;
    // Long Cebu circuits need a wider extent than the default Mandaue overview.
    if (offline) map.setMinZoom(9);
    map.doubleClickZoom.disable();
    map.addSource("draft", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    for (const [id, color, width] of [["outline", "#ffffff", 9], ["path", "#00796e", 5]] as const) {
      map.addLayer({
        id, type: "line", source: "draft", layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": color, "line-width": width },
      });
    }
    fitDraft(view);
    return () => {
      if (!map.style) return;
      map.removeLayer("path");
      map.removeLayer("outline");
      map.removeSource("draft");
    };
  }, [view, offline]);

  useEffect(() => {
    if (view && mode === "preview") fitDraft(view);
  }, [view, mode]);

  useEffect(() => {
    view?.map.getSource<GeoJSONSource>("draft")?.setData(vertices.length < 2
      ? { type: "FeatureCollection", features: [] }
      : { type: "LineString", coordinates: vertices });
  }, [view, vertices]);

  useEffect(() => {
    if (!view) return;
    const { map, lib } = view;
    function marker(point: Coordinate, index: number, kind: "path" | "stops", label: string) {
      const editable = mode === kind;
      const element = document.createElement(editable ? "button" : "span");
      element.className = `edit-pin ${kind} ${editable && selected === index ? "selected" : ""}`;
      element.textContent = label;
      if (label === "Start") element.classList.add("path-start");
      element.setAttribute("aria-label", (kind === "path" ? "Path point " : "Stop ") + (index + 1));
      if (editable) {
        element.setAttribute("type", "button");
        element.addEventListener("click", (event) => {
          event.stopPropagation();
          selectMarker(index);
        });
      } else {
        element.style.pointerEvents = "none";
      }
      const pin = new lib.Marker({ element, draggable: editable }).setLngLat(point).addTo(map);
      pin.on("dragend", () => {
        const { lng, lat } = pin.getLngLat();
        moveMarker(index, [lng, lat]);
      });
      return pin;
    }
    const pins = stops.map(({ point }, index) => marker(point, index, "stops", String(index + 1)));
    if (mode === "path") {
      // Keep the full line, but avoid stacking hundreds of draggable buttons at overview zoom.
      const handles = new Map<number, ReturnType<typeof marker>>();
      function drawHandles() {
        const bounds = map.getBounds();
        const cells = new Set<string>();
        const visible = new Set<number>();
        vertices.forEach((point, index) => {
          if (!bounds.contains(point)) return;
          const { x, y } = map.project(point);
          const cell = `${Math.floor(x / 16)},${Math.floor(y / 16)}`;
          if (cells.has(cell) && index !== selected) return;
          cells.add(cell);
          visible.add(index);
          if (!handles.has(index)) handles.set(index, marker(point, index, "path", ""));
        });
        handles.forEach((handle, index) => {
          if (visible.has(index)) return;
          handle.remove();
          handles.delete(index);
        });
      }
      drawHandles();
      map.on("moveend", drawHandles);
      return () => {
        map.off("moveend", drawHandles);
        handles.forEach((handle) => handle.remove());
        pins.forEach((pin) => pin.remove());
      };
    } else if (vertices.length) {
      pins.push(marker(vertices[0], 0, "path", "Start"));
      if (vertices.length > 1) pins.push(marker(vertices.at(-1)!, vertices.length - 1, "path", "End"));
    }
    return () => { pins.forEach((pin) => pin.remove()); };
  }, [view, mode, vertices, stops, selected]);

  return (
    <div className={`editor-map ${mode === "preview" ? "" : "choosing"}`}>
      <div ref={container} className="map-canvas" />
      {view ? (
        <div className="editor-zoom grid gap-1">
          <Button isIconOnly className="admin-button" aria-label="Fit direction" onPress={() => fit(view, draft, pin)}><Maximize /></Button>
          <Button isIconOnly className="admin-button" aria-label="Zoom in" onPress={() => view.map.zoomIn()}><Plus /></Button>
          <Button isIconOnly className="admin-button" aria-label="Zoom out" onPress={() => view.map.zoomOut()}><Minus /></Button>
        </div>
      ) : <span className="relative" role="status">{error ? "Map unavailable. Check WebGL and reload." : "Loading map…"}</span>}
    </div>
  );
}
