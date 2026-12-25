import { Button, Input, Label, TextField } from "@heroui/react";
import { ArrowDown, ArrowLeft, ArrowUp, Eye, MapPin, Route, Save, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { InventoryRoute } from "@/lib/server/admin-routes";
import { isOsmDirection, lugarDirectionId, needsReviewDetails, validateDirection } from "@/lib/direction";
import type { Coordinate, DirectionDraft, EditorStop } from "@/lib/direction";
import { DirectionMap } from "./direction-map";
import type { Mode } from "./direction-map";
import type { MapReference } from "./jtransit";

type Props = { route: InventoryRoute; id?: string; reference?: MapReference; onClose: () => void };

export function DirectionEditor({ route, id, reference, onClose }: Props) {
  const [initial, setInitial] = useState<DirectionDraft | null>(id ? null : reference?.draft ?? {
    code: route.code, source: route.source, id: null, revision: null,
    label: "", destination: "", vertices: [], stops: [],
  });
  const [error, setError] = useState("");
  useEffect(() => {
    window.scrollTo(0, 0);
    if (!id) return;
    const controller = new AbortController();
    async function load(directionId: string) {
      const response = await fetch(`/api/admin/routes?directionId=${encodeURIComponent(directionId)}`, {
        signal: controller.signal, cache: "no-store",
      });
      if (!response.ok) throw new Error();
      setInitial(await response.json());
    }
    load(id).catch(() => {
      if (!controller.signal.aborted) setError("Unable to load direction. Check your connection and sign-in.");
    });
    return () => controller.abort();
  }, [id]);

  if (!initial) return <section className="admin-notice">
    <p role="status">{error || "Loading direction…"}</p>
    <Button className="admin-button" onPress={onClose}>Back to inventory</Button>
  </section>;
  return <Editor initial={initial} reference={reference} onClose={onClose} />;
}

const tools = [
  ["path", Route, "Draw path"],
  ["stops", MapPin, "Add stops"],
  ["preview", Eye, "Preview"],
] as const;

function Editor({ initial, reference, onClose }: {
  initial: DirectionDraft; reference?: MapReference; onClose: () => void;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [mode, setMode] = useState<Mode>(initial.id || reference ? "preview" : "path");
  const [nextName, setNextName] = useState("");
  const { pin, names } = reference ?? {};
  const [selected, setSelected] = useState(-1);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { vertices, stops } = draft;
  const needsDetails = needsReviewDetails(draft.code, draft, stops.map((stop) => stop.side));

  function update(change: Partial<DirectionDraft>) {
    setDraft({ ...draft, ...change });
    setError("");
  }

  function changeStop(index: number, change: Partial<EditorStop>) {
    update({ stops: stops.map((stop, i) => i === index ? { ...stop, ...change } : stop) });
  }

  function add(point: Coordinate) {
    if (mode === "path") {
      const index = selected < 0 ? vertices.length : selected + 1;
      const next = vertices.slice();
      next.splice(index, 0, point);
      update({ vertices: next });
      setSelected(index);
    } else if (mode === "stops") {
      update({ stops: [...stops, { id: null, point, name: nextName, side: "" }] });
      setNextName("");
      setSelected(stops.length);
    }
  }

  function move(index: number, point: Coordinate) {
    if (mode === "path") update({ vertices: vertices.map((p, i) => index === i ? point : p) });
    if (mode === "stops") changeStop(index, { point });
    setSelected(index);
  }

  function reorder(index: number, offset: number) {
    const next = stops.slice();
    const [stop] = next.splice(index, 1);
    if (offset) next.splice(index + offset, 0, stop);
    update({ stops: next });
    setMode("stops");
    setSelected(offset ? index + offset : -1);
  }

  async function save() {
    const invalid = validateDirection(draft);
    if (invalid) return setError(invalid);
    setBusy(true);
    try {
      const response = await fetch("/api/admin/routes", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "saveDirection", draft }),
      });
      if (response.ok) {
        router.refresh();
        onClose();
        return;
      }
      setError((await response.json()).error);
    } catch {
      setError("Unable to save. Check your connection and try again.");
    }
    setBusy(false);
  }

  return (
    <div className="direction-editor">
      <div className="flex items-center justify-between gap-3 flex-wrap mb-5">
        <div className="flex items-center gap-3">
          <Button className="admin-button" isIconOnly aria-label="Back to inventory" isDisabled={busy}
            onPress={() => { if (draft === initial || window.confirm("Discard unsaved changes?")) onClose(); }}>
            <ArrowLeft />
          </Button>
          <span className="route-code">{draft.code}</span>
          <h1>{draft.id ? "Edit direction" : "New direction"}</h1>
        </div>
        <Button className="primary" onPress={save} isDisabled={busy || (draft === initial && !reference)}>
          <Save /> {busy ? "Saving…" : "Save draft"}
        </Button>
      </div>
      {error && <p className="warning mb-3" role="alert">{error}</p>}
      <div className="editor-layout" inert={busy}>
        <section className="editor-panel drawing">
          <div className="editor-tools flex gap-1">
            {tools.map(([key, Icon, title]) => (
              <Button key={key} className="admin-button" aria-pressed={mode === key}
                onPress={() => { setMode(key); setSelected(-1); }}>
                <Icon size={17} />{title}
              </Button>
            ))}
          </div>
          <DirectionMap key={String(offline)} offline={offline} fallback={() => setOffline(true)} pin={pin}
            draft={draft} mode={mode} selected={selected} add={add} move={move} select={setSelected} />
          <div className="editor-caption">
            <div className="flex justify-between items-center gap-2 flex-wrap">
              <strong>{vertices.length} path points · {stops.length} {stops.length === 1 ? "stop" : "stops"}</strong>
              {mode === "path" && selected >= 0 &&
                <Button size="sm" className="admin-button" variant="outline" onPress={() => {
                  update({ vertices: vertices.filter((_, i) => i !== selected) });
                  setSelected(-1);
                }}><Trash2 size={15} /> Remove point {selected + 1}</Button>}
            </div>
            {pin && <p>Planner pin · {pin.name} ({pin.lat}, {pin.lng}). Boarding location unknown.</p>}
            {!!names?.length && mode === "preview" && <p>{names.length} listed stops · {names[0]} → {names.at(-1)}</p>}
            {reference && !vertices.length && <p className="warning">No route path supplied. Draw only a confirmed path.</p>}
            {!!names?.length && mode === "stops" && <label className="block my-2">
              Name for next pin
              <select className="block w-full rounded-lg border p-2 mt-1" value={nextName}
                onChange={(event) => setNextName(event.target.value)}>
                <option value="">Enter manually</option>
                {names.map((name, index) => <option key={index} value={name}>{index + 1}. {name}</option>)}
              </select>
            </label>}
            <p>{mode === "path" ? "Zoom in for more points. Drag to move a point or select one and tap to insert after it." :
              mode === "stops" ? "Tap to add a boarding point. Drag a numbered pin to adjust its location." :
                `${draft.label || "Direction"} → ${draft.destination || "Destination"}`}</p>
            {offline && <p>Using the Mandaue overview. <button className="underline" onClick={() => setOffline(false)}>Retry live map</button></p>}
          </div>
        </section>
        <div className="editor-details grid gap-4">
          <section className="editor-panel grid gap-3">
            <h2>Direction details</h2>
            {draft.id === lugarDirectionId(draft.code) && <div>
              <p>Path from <a className="underline" href="https://github.com/lugarph/lugar-ph-routes"
                target="_blank" rel="noreferrer">Lugar.ph</a> · © OpenStreetMap contributors · ODbL 1.0</p>
              {needsDetails && <p className="warning">
                This path may include a return trip. You can save path edits now. Before review, check travel order,
                replace the direction label and destination, and add confirmed boarding points.
              </p>}
            </div>}
            {isOsmDirection(draft.id) && <div>
              <p>Path from <a className="underline" href={`https://www.openstreetmap.org/relation/${draft.id?.split(":")[2]}`}
                target="_blank" rel="noreferrer">OpenStreetMap</a> · © OpenStreetMap contributors · ODbL 1.0</p>
              {needsDetails && <p className="warning">
                These pins are candidate stops. You can save edits now. Before review, replace the OSM label,
                confirm the destination, and check each boarding location and street side.
              </p>}
            </div>}
            {reference && <p className="warning">Unverified {names ? "JTransit listing" : "GeoJSON preview"}.
              Confirm the destination, travel order and boarding sides before review.</p>}
            {([["label", "Direction label", 100], ["destination", "Destination", 160], ["source", "Source", 500]] as const)
              .map(([key, label, limit]) => (
                <TextField key={key} value={draft[key]} isRequired maxLength={limit}
                  onChange={(value) => update({ [key]: value })}>
                  <Label>{label}</Label><Input />
                </TextField>
              ))}
            <p>{draft.id ? "Saving withdraws this direction from public results until it’s verified again." :
              "Drafts stay out of public results until verified and published."}</p>
          </section>
          <section className="editor-panel">
            <h2>Boarding order</h2>
            {!stops.length && <p>Choose Add stops and tap the map where passengers board.</p>}
            <ol>
              {stops.map((stop, index) => (
                <li key={index} className="stop-row grid gap-2" data-selected={mode === "stops" && selected === index}>
                  <div className="flex items-center gap-1">
                    <strong className="mr-auto">Stop {index + 1}</strong>
                    <Button className="admin-button" isIconOnly aria-label={`Move stop ${index + 1} up`}
                      isDisabled={!index} onPress={() => reorder(index, -1)}><ArrowUp /></Button>
                    <Button className="admin-button" isIconOnly aria-label={`Move stop ${index + 1} down`}
                      isDisabled={index === stops.length - 1} onPress={() => reorder(index, 1)}><ArrowDown /></Button>
                    <Button className="admin-button" isIconOnly aria-label={`Remove stop ${index + 1}`}
                      onPress={() => reorder(index, 0)}><Trash2 /></Button>
                  </div>
                  <p>Lat {stop.point[1].toFixed(7)} · Lng {stop.point[0].toFixed(7)}</p>
                  <TextField value={stop.name} isRequired maxLength={160} onChange={(name) => changeStop(index, { name })}>
                    <Label>Stop name</Label><Input />
                  </TextField>
                  <TextField value={stop.side} isRequired maxLength={160} onChange={(side) => changeStop(index, { side })}>
                    <Label>Boarding side</Label><Input placeholder="Street side or nearby landmark" />
                  </TextField>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
