import { Button, Modal } from "@heroui/react";
import { Download, ExternalLink, ListOrdered, MapPin } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { catalog, jTransitListing } from "@/lib/server/jtransit";
import type { DirectionDraft } from "@/lib/direction";
import { readRouteFile } from "@/lib/route-geojson";

type Catalog = typeof catalog;
type Listing = NonNullable<ReturnType<typeof jTransitListing>>;
export type MapReference = {
  draft: DirectionDraft;
  names?: string[];
  pin?: Listing["plannerPin"];
};

export function JTransitImport({ snapshot, existing, onComplete, onFile }: {
  snapshot: Catalog;
  existing: Set<string>;
  onComplete: (message: string) => void;
  onFile: (drafts: DirectionDraft[]) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = snapshot.codes.filter((code) => !existing.has(code));
  const skipped = snapshot.codes.length - pending.length;

  async function preview(file: File) {
    setError("");
    setBusy(true);
    try {
      if (file.size > 32 * 1024 * 1024) throw new Error("Choose a file up to 32 MB.");
      const drafts = readRouteFile(JSON.parse(await file.text()), snapshot.codes, file.name);
      if (drafts.some(({ code }) => !existing.has(code))) {
        throw new Error("Import the missing route codes before previewing this file.");
      }
      onFile(drafts);
      setOpen(false);
    } catch (error) {
      setError(error instanceof Error && !(error instanceof SyntaxError) ? error.message : "Unable to read GeoJSON.");
    } finally {
      setBusy(false);
    }
  }

  async function runImport() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/routes", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "importJTransit" }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error);
        return;
      }
      onComplete(`JTransit import complete. Drafts created: ${result.created}. Existing routes skipped: ${result.skipped}.`);
      setOpen(false);
      router.refresh();
    } catch {
      setError("Couldn’t confirm the import. Retry safely or reload the inventory.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button className="admin-button" variant="outline" onPress={() => { setError(""); setOpen(true); }}>
        <Download size={17} /> Import JTransit
      </Button>
      <Modal.Backdrop isOpen={open} isDismissable={!busy} onOpenChange={setOpen}>
        <Modal.Container size="md" placement="center" scroll="inside">
          <Modal.Dialog className="admin-dialog">
            <Modal.Header><Modal.Heading>Import JTransit routes</Modal.Heading></Modal.Header>
            <Modal.Body>
              <p>{snapshot.codes.length} listings · Snapshot from {snapshot.retrievedOn}</p>
              <div className="import-summary">
                <div><strong>{pending.length}</strong>New drafts</div>
                <div><strong>{skipped}</strong>Already in inventory</div>
              </div>
              <p>{snapshot.plannerPins} listings have a trip-planner pin. The snapshot has no paths or boarding coordinates.</p>
              {!!snapshot.withoutStops.length && <p>Codes without stop lists · {snapshot.withoutStops.join(", ")}</p>}
              {pending.length ? <>
                <p>New routes stay unpublished. Existing routes and their verification status stay unchanged.</p>
                <details className="my-2">
                  <summary className="cursor-pointer text-sm font-semibold">Preview new route codes</summary>
                  <p>{pending.join(", ")}</p>
                </details>
              </> : <p>All route codes in this snapshot are already in the inventory.</p>}
              <label className="mt-3">Preview GeoJSON for existing routes
                <input className="mt-2 p-2 text-sm" type="file" accept=".geojson,.json" disabled={busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void preview(file);
                  }} />
              </label>
              <p>Use a FeatureCollection with code and label on each LineString and Point.
                Loading a file replaces the local preview. Save each direction in the editor to keep it.</p>
              {error && <p role="alert" className="warning">{error}</p>}
            </Modal.Body>
            <Modal.Footer>
              <Button className="admin-button" variant="outline" isDisabled={busy} onPress={() => setOpen(false)}>
                {pending.length ? "Cancel" : "Close"}
              </Button>
              {!!pending.length && <Button className="primary" isDisabled={busy} onPress={runImport}>
                {busy ? "Importing…" : `Import ${pending.length} ${pending.length === 1 ? "draft" : "drafts"}`}
              </Button>}
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}

export function JTransitReference({ code, onMap }: { code: string; onMap: (ref: MapReference) => void }) {
  const [open, setOpen] = useState(false);
  const [listing, setListing] = useState<Listing>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open || listing?.code === code) return;
    const controller = new AbortController();
    async function load() {
      const response = await fetch(`/api/admin/routes?jtransit=${encodeURIComponent(code)}`, {
        signal: controller.signal, cache: "no-store",
      });
      if (!response.ok) throw new Error();
      setListing(await response.json());
    }
    load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [code, open, listing]);

  return (
    <>
      <Button className="admin-button" variant="outline" onPress={() => { setFailed(false); setOpen(true); }}>
        <ListOrdered size={16} /> JTransit reference
      </Button>
      <Modal.Backdrop isOpen={open} onOpenChange={setOpen}>
        <Modal.Container size="lg" placement="center" scroll="inside">
          <Modal.Dialog className="admin-dialog">
            <Modal.Header><Modal.Heading>{code} · JTransit reference</Modal.Heading></Modal.Header>
            <Modal.Body>
              {listing?.code === code ? <>
                <p className="warning">Unverified listing from {listing.retrievedOn}. Confirm the actual stops and boarding sides locally.</p>
                <p>{listing.plannerPin ? `Planner pin · ${listing.plannerPin.name} (${listing.plannerPin.lat}, ${listing.plannerPin.lng})`
                  : "No planner pin available."} No path or boarding coordinates supplied.</p>
                <div className="flex gap-2 flex-wrap my-3">
                  {(listing.directions.length ? listing.directions : [{ label: "", stops: [] }]).map(({ label, stops }) =>
                    <Button key={label} className="admin-button" variant="outline" onPress={() => onMap({
                      draft: {
                        code, label, destination: "", source: `${listing.source} · ${listing.retrievedOn} · Unverified`,
                        id: null, revision: null, vertices: [], stops: [],
                      },
                      names: stops, pin: listing.plannerPin,
                    })}>
                      <MapPin size={16} /> {label ? `Map ${label.toLowerCase()}` : "Open map"}
                    </Button>)}
                </div>
                {!listing.directions.length && <p>No stop list was available for this route.</p>}
                {listing.directions.map(({ label, stops }) => (
                  <details className="reference-list" key={label}>
                    <summary>{label} ({stops.length})</summary>
                    <ol className="list-decimal pl-6">
                      {stops.map((stop, index) => <li key={index}>{stop}</li>)}
                    </ol>
                  </details>
                ))}
                <p>{listing.attribution} · <a className="underline" href={listing.license} target="_blank" rel="noreferrer">ODbL</a></p>
              </> : <p role="status">{failed ? "Unable to load the listing. Reopen to retry." : "Loading listing…"}</p>}
            </Modal.Body>
            <Modal.Footer>
              {listing && <a className="admin-access mr-auto" href={listing.source} target="_blank" rel="noreferrer">
                Open JTransit <ExternalLink size={15} />
              </a>}
              <Button className="admin-button" variant="outline" onPress={() => setOpen(false)}>Close</Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}
