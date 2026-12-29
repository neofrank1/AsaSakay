import { Button, Modal } from "@heroui/react";
import { Download } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { DirectionDraft } from "@/lib/direction";
import { readRouteFile } from "@/lib/route-geojson";

export function CatalogImport({ codes, existing, onComplete, onFile }: {
  codes: string[];
  existing: Set<string>;
  onComplete: (message: string) => void;
  onFile: (drafts: DirectionDraft[]) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = codes.filter((code) => !existing.has(code));
  const skipped = codes.length - pending.length;

  async function preview(file: File) {
    setError("");
    setBusy(true);
    try {
      if (file.size > 32 * 1024 * 1024) throw new Error("Choose a file up to 32 MB.");
      const drafts = readRouteFile(JSON.parse(await file.text()), [...existing], file.name);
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
        body: JSON.stringify({ action: "importCatalog" }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error);
        return;
      }
      onComplete(`Created ${result.created} drafts. Skipped ${result.skipped} existing routes.`);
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
        <Download size={17} /> Import routes
      </Button>
      <Modal.Backdrop isOpen={open} isDismissable={!busy} onOpenChange={setOpen}>
        <Modal.Container size="md" placement="center" scroll="inside">
          <Modal.Dialog className="admin-dialog">
            <Modal.Header><Modal.Heading>Import routes</Modal.Heading></Modal.Header>
            <Modal.Body>
              <p>{codes.length} routes from Lugar.ph and OpenStreetMap</p>
              <div className="import-summary">
                <div><strong>{pending.length}</strong>New drafts</div>
                <div><strong>{skipped}</strong>Already in inventory</div>
              </div>
              <p>Importing adds route codes only. Use the database import commands to load the saved paths.</p>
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
