import { Button, Input, Label, Modal, TextField } from "@heroui/react";
import { ArrowLeft, CheckCircle2, Eye, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { isVerified, reviewRecords, reviewTargets } from "@/lib/review";
import type { DirectionReview, Operation, ReviewRecord } from "@/lib/review";
import { DirectionMap } from "./direction-map";

type Choice = { operation: Operation; target: string };
const verbs = { verify: "Verify", publish: "Publish", deactivate: "Deactivate" };

function Confirmation({ review, choice, cancel, saved }: {
  review: DirectionReview;
  choice: Choice;
  cancel: () => void;
  saved: (updated: DirectionReview) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { operation, target } = choice;
  const targets = reviewTargets(review, operation, target);
  const shared = targets.filter((item) => (item.uses ?? 0) > 1);
  const verb = verbs[operation];
  const subject = target === "all" ? `${targets.length} ${targets.length === 1 ? "record" : "records"}` :
    target.startsWith("link:") ? "stop on this direction" :
    target.startsWith("point:") ? "boarding point" : target;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const response = await fetch("/api/admin/routes", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "review", id: review.draft.id, version: review.version, ...choice,
          source: fields.get("source"), verifiedOn: fields.get("verifiedOn"),
        }),
      });
      const result = await response.json();
      if (response.ok) return saved(result);
      setError(result.error);
    } catch {
      setError("Unable to confirm this change. Reload the review to check its status.");
    }
    setBusy(false);
  }

  return (
    <Modal.Backdrop isOpen isDismissable={!busy} onOpenChange={(open) => { if (!open) cancel(); }}>
      <Modal.Container size="md" placement="center" scroll="inside">
        <Modal.Dialog className="admin-dialog">
          <Modal.Header><Modal.Heading>{verb} {subject}?</Modal.Heading></Modal.Header>
          <Modal.Body>
            <form method="post" onSubmit={submit} className="grid gap-4">
              <div>
                <strong className="wrap-anywhere">{target === "all" ? review.direction.title : targets[0].title}</strong>
                {operation === "verify" ?
                  <p>Confirm you checked {target === "all" ? "all drafts for this trip" : "this record"} against a local source. Verification keeps drafts private.</p> :
                  operation === "publish" ?
                    <p>{target === "all" ? "Activate every inactive record for this trip, including any previously deactivated stops." :
                      "This record becomes active. Public results require an active, verified route, direction, boarding point and stop assignment."}</p> :
                    <p>{target.startsWith("link:") ? "Remove this stop from this direction only." :
                      "Hide all public results that depend on this record. Verification will be preserved."}</p>}
                {targets.some((row) => row.key === "route") && <p className="warning">Route status applies to every direction on {review.draft.code}.</p>}
                {!!shared.length && <p className="warning">This affects every direction using these shared points · {shared.map((row) => row.title).join(", ")}.</p>}
              </div>
              {operation === "verify" && <>
                <TextField name="source" isRequired maxLength={500}>
                  <Label>Verification source</Label><Input placeholder="Field visit or local reference" />
                </TextField>
                <TextField name="verifiedOn" type="date" isRequired defaultValue={review.today}>
                  <Label>Verified on</Label><Input max={review.today} />
                </TextField>
              </>}
              {error && <p className="warning" role="alert">{error}</p>}
              <div className="flex gap-3">
                <Button className="secondary" onPress={cancel} isDisabled={busy}>Cancel</Button>
                <Button className="primary" type="submit" isDisabled={busy}>{busy ? "Saving…" : verb}</Button>
              </div>
            </form>
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

export function Review({ id, onClose }: { id: string; onClose: () => void }) {
  const router = useRouter();
  const [review, setReview] = useState<DirectionReview>();
  const [choice, setChoice] = useState<Choice>();
  const [offline, setOffline] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    window.scrollTo(0, 0);
    const controller = new AbortController();
    async function load() {
      const response = await fetch(`/api/admin/routes?directionId=${encodeURIComponent(id)}&review=1`,
        { signal: controller.signal, cache: "no-store" });
      if (!response.ok) throw new Error();
      setReview(await response.json());
    }
    load().catch(() => {
      if (!controller.signal.aborted) setMessage("Unable to load review. Check your connection and sign-in.");
    });
    return () => controller.abort();
  }, [id]);

  if (!review) return <section className="admin-notice">
    <p role="status">{message || "Loading review…"}</p>
    <Button className="admin-button" onPress={onClose}>Back to inventory</Button>
  </section>;

  const { route, direction, stops, today, draft } = review;
  const records = reviewRecords(review);
  const drafts = records.filter((row) => !isVerified(row, today)).length;
  const live = (row: ReviewRecord) => row.active && isVerified(row, today);
  const visible = ({ point, link }: DirectionReview["stops"][number]) =>
    live(route) && live(direction) && live(point) && live(link);
  const count = stops.filter(visible).length;

  function control(item: ReviewRecord, label: string) {
    const operation = item.active ? "deactivate" : isVerified(item, today) ? "publish" : "verify";
    return (
      <div className="review-row">
        <div>
          <strong>{label}</strong>
          <p>{item.active ? "Active" : isVerified(item, today) ? "Inactive" : "Draft"}
            {item.verifiedOn && ` · Verified ${item.verifiedOn}`}</p>
          <p>{item.source}</p>
          {(item.uses ?? 0) > 1 && <p className="warning">Shared by {item.uses} directions</p>}
        </div>
        <Button className="admin-button" variant="outline" size="sm"
          aria-label={`${verbs[operation]} ${label} · ${item.title}`}
          onPress={() => setChoice({ operation, target: item.key })}>{verbs[operation]}</Button>
      </div>
    );
  }

  return (
    <div className="direction-editor review">
      <div className="flex items-center gap-3 flex-wrap mb-5">
        <Button className="admin-button" isIconOnly aria-label="Back to inventory" onPress={() => {
          router.refresh();
          onClose();
        }}><ArrowLeft /></Button>
        <span className="route-code">{draft.code}</span>
        <h1>Review direction</h1>
      </div>
      <div className="editor-layout">
        <section className="editor-panel drawing">
          <div className="editor-caption">
            <h2>{direction.title}</h2>
            <p>{route.title}</p>
          </div>
          <DirectionMap key={String(offline)} offline={offline} fallback={() => setOffline(true)}
            draft={draft} mode="preview" selected={-1} add={() => {}} select={() => {}} move={() => {}} />
          <div className="editor-caption">
            <strong>{count} of {stops.length} stops visible in public search</strong>
            {offline && <p>Mandaue overview only. <button className="underline" onClick={() => setOffline(false)}>Retry live map</button></p>}
          </div>
        </section>
        <div className="editor-details grid gap-4">
          <section className="editor-panel">
            <h2 className="flex items-center gap-2"><ShieldCheck size={18} /> Publication</h2>
            <p>Check the path, destination, stop order and boarding sides with a local source.</p>
            <p>Each result needs four active, verified records. Use the individual controls below for partial changes.</p>
            {!!drafts ? <Button className="primary mt-4" onPress={() => setChoice({ operation: "verify", target: "all" })}>
              <CheckCircle2 /> Verify drafts ({drafts})
            </Button> : count < stops.length && <Button className="primary mt-4" onPress={() => setChoice({ operation: "publish", target: "all" })}>
              <Eye /> Publish all stops
            </Button>}
            {message && <p role="status" className="review-message">{message}</p>}
          </section>
          <section className="editor-panel">
            <h2>Trip details</h2>
            {control(route, "Route")}
            {control(direction, "Direction")}
          </section>
          <section className="editor-panel">
            <h2>Boarding points</h2>
            <p>A point applies everywhere it’s used. An assignment applies only to this direction.</p>
            {stops.map((stop, i) => (
              <div key={stop.point.key} className="review-stop">
                <h3>{i + 1}. {stop.point.title}</h3>
                <p>{draft.stops[i].side}</p>
                <span className={visible(stop) ? "public" : ""}>{visible(stop) ? "Public" : "Hidden"}</span>
                {control(stop.point, "Point")}
                {control(stop.link, "Assignment")}
              </div>
            ))}
          </section>
        </div>
      </div>
      {choice && <Confirmation review={review} choice={choice} cancel={() => setChoice(undefined)}
        saved={(updated) => {
          setReview(updated);
          setMessage(choice.operation === "verify" ? "Verification saved." :
            choice.operation === "publish" ? "Publication settings saved." : "Record deactivated.");
          setChoice(undefined);
        }} />}
    </div>
  );
}
