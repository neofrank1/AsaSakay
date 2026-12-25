import { Button, Modal } from "@heroui/react";
import { Download, ExternalLink, ListOrdered } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { catalog, jTransitListing } from "@/lib/server/jtransit";

type Catalog = typeof catalog;
type Listing = NonNullable<ReturnType<typeof jTransitListing>>;

export function JTransitImport({ snapshot, existing, onComplete }: {
  snapshot: Catalog;
  existing: Set<string>;
  onComplete: (message: string) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = snapshot.codes.filter((code) => !existing.has(code));
  const skipped = snapshot.codes.length - pending.length;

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
              {pending.length ? <>
                <p>New routes stay unpublished. Existing routes and their verification status stay unchanged.</p>
                <p>Stop names are for reference only. Add paths and boarding sides after local checks.</p>
                {!!snapshot.withoutStops.length && <p>Codes without stop lists · {snapshot.withoutStops.join(", ")}</p>}
                <details className="my-2">
                  <summary className="cursor-pointer text-sm font-semibold">Preview new route codes</summary>
                  <p>{pending.join(", ")}</p>
                </details>
              </> : <p>All route codes in this snapshot are already in the inventory.</p>}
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

export function JTransitReference({ code }: { code: string }) {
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
