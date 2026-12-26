"use client";

import { Button, Input, Label, Modal, TextField } from "@heroui/react";
import { ArrowRight, BusFront, ChevronDown, CirclePause, FilePenLine, LogOut, MapPin, Pencil, Plus, Search, ShieldCheck } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import type { FormEvent } from "react";
import { JTransitImport, JTransitReference } from "./jtransit";
import type { MapReference } from "./jtransit";
import type { DirectionDraft } from "@/lib/direction";
import { isOsmDirection, lugarDirectionId } from "@/lib/direction";
import type { catalog } from "@/lib/server/jtransit";
import { Review } from "./review";
import { DirectionEditor } from "./direction-editor";
import type { InventoryRoute } from "@/lib/server/admin-routes";

async function submit(url: string, body: object) {
  return fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), cache: "no-store",
  });
}

export function SignIn() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const response = await submit("/api/auth/sign-in/email", {
        email: fields.get("email"), password: fields.get("password"), rememberMe: false,
      });
      if (response.ok) return window.location.replace("/admin");
      setMessage(response.status === 429 ? "Too many attempts. Please wait before trying again." :
        "Sign-in failed. Check your email and password.");
    } catch {
      setMessage("Unable to connect. Please try again.");
    }
    setBusy(false);
  }

  return (
    <section className="admin-login">
      <div className="illustration" aria-hidden="true" />
      <form method="post" className="grid gap-5" onSubmit={login}>
        <div>
          <h1>Admin sign in</h1>
          <p>Manage Mandaue’s jeepney routes and stops.</p>
        </div>
        <TextField name="email" type="email" autoComplete="username" isRequired>
          <Label>Email address</Label>
          <Input placeholder="you@example.com" />
        </TextField>
        <TextField name="password" type="password" autoComplete="current-password" isRequired>
          <Label>Password</Label>
          <Input />
        </TextField>
        {message && <p className="warning" role="alert">{message}</p>}
        <Button type="submit" className="primary" isDisabled={busy}>
          {busy ? "Signing in…" : "Sign in"} <ArrowRight />
        </Button>
        <span className="admin-access"><ShieldCheck size={16} /> Authorized administrators only</span>
      </form>
    </section>
  );
}

export function SignOut() {
  const [error, setError] = useState(false);
  async function logout() {
    try {
      const response = await submit("/api/auth/sign-out", {});
      if (response.ok) return window.location.replace("/admin");
    } catch {
      // Keep the current view until the server confirms sign-out.
    }
    setError(true);
  }
  return (
    <Button variant="outline" onPress={logout} className="admin-button">
      <LogOut size={16} /> {error ? "Retry sign out" : "Sign out"}
    </Button>
  );
}

type Change = { action: "create" } | { action: "edit" | "deactivate"; route: InventoryRoute };

function RouteForm({ change, close }: { change: Change; close: () => void }) {
  const route = change.action === "create" ? undefined : change.route;
  const deactivate = change.action === "deactivate";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const response = await submit("/api/admin/routes", {
        action: change.action, code: route?.code ?? fields.get("code"),
        name: fields.get("name"), source: fields.get("source"),
      });
      if (response.ok || response.status === 401 || response.status === 403) {
        return window.location.replace("/admin");
      }
      setError((await response.json()).error);
    } catch {
      setError("Unable to save. Check your connection and try again.");
    }
    setBusy(false);
  }
  return (
    <Modal.Backdrop isOpen isDismissable={!busy} onOpenChange={(open) => { if (!open) close(); }}>
      <Modal.Container size="sm" placement="center" scroll="inside">
        <Modal.Dialog className="admin-dialog">
          <Modal.Header>
            <Modal.Heading>{deactivate ? `Deactivate ${route?.code}?` : route ? `Edit ${route.code}` : "New route"}</Modal.Heading>
          </Modal.Header>
          <Modal.Body>
            <form method="post" onSubmit={save} className="grid gap-4">
              {deactivate ? (
                <p>This removes {route?.name} from public searches. Other routes using the same stops stay available.</p>
              ) : (
                <>
                  {!route && <TextField name="code" isRequired maxLength={40}>
                    <Label>Route code</Label>
                    <Input placeholder="e.g. 21D" />
                  </TextField>}
                  <TextField name="name" isRequired maxLength={160} defaultValue={route?.name}>
                    <Label>Route name</Label><Input />
                  </TextField>
                  <TextField name="source" isRequired maxLength={500} defaultValue={route?.source}>
                    <Label>Source</Label><Input placeholder="Where did these details come from?" />
                  </TextField>
                  <p>{route?.active ? "Saving removes this route from public results until it’s verified again." :
                    "Drafts stay out of public results until reviewed and published."}</p>
                </>
              )}
              {error && <p className="warning" role="alert">{error}</p>}
              <div className="flex gap-3">
                <Button className="secondary" onPress={close} isDisabled={busy}>Cancel</Button>
                <Button className="primary" type="submit" isDisabled={busy}>
                  {busy ? "Saving…" : deactivate ? "Deactivate" : "Save draft"}
                </Button>
              </div>
            </form>
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

export function Dashboard({ name, routes, catalog: snapshot, preview }: {
  name: string; routes: InventoryRoute[]; catalog: typeof catalog; preview: boolean;
}) {
  const [receipt, setReceipt] = useState("");
  const [search, setSearch] = useState("");
  const [source, setSource] = useState<"lugar" | "osm" | null>(null);
  const [change, setChange] = useState<Change | null>(null);
  const [editor, setEditor] = useState<{ route: InventoryRoute; id?: string; reference?: MapReference } | null>(null);
  const [previews, setPreviews] = useState<DirectionDraft[]>([]);
  const [reviewId, setReviewId] = useState<string | null>(null);
  if (reviewId) return <Review id={reviewId} onClose={() => setReviewId(null)} />;
  if (editor) return <DirectionEditor {...editor} onClose={() => setEditor(null)} />;

  const existing = new Set(routes.map((route) => route.code));
  const lugarRoutes = routes.filter((route) =>
    route.directions.some(({ id }) => id === lugarDirectionId(route.code)));
  const osmRoutes = routes.filter((route) => route.directions.some(({ id }) => isOsmDirection(id)));
  const filtered = source === "lugar" ? lugarRoutes : source === "osm" ? osmRoutes : routes;
  const visible = filtered.filter((route) =>
    [route.code, route.name, ...route.directions.map((d) => d.destination)].some((value) =>
      value.toLowerCase().includes(search.toLowerCase().trim())));
  const published = routes.filter((route) => route.published > 0).length;
  const drafts = routes.filter((route) => !route.verifiedOn).length;
  const options = routes.reduce((count, route) => count + route.published, 0);

  return (
    <div className="inventory">
      <div className="flex items-center justify-between gap-3">
        <span className="admin-access"><ShieldCheck size={17} />{name}</span>
        <SignOut />
      </div>
      <div className="flex items-center justify-between gap-3 flex-wrap my-6">
        <div><h1>Route inventory</h1><p>Mandaue City, Cebu</p></div>
        <div className="flex items-center flex-wrap gap-2">
          {preview && <Link className="route-nav flex items-center gap-1" href="/admin/preview">
            <MapPin size={16} /> Test recommendations
          </Link>}
          <JTransitImport snapshot={snapshot} existing={existing} onFile={(drafts) => {
            setSearch("");
            setPreviews(drafts);
          }} onComplete={(message) => {
            setSearch("");
            setReceipt(message);
          }} />
          <Button className="primary" onPress={() => setChange({ action: "create" })}><Plus /> New route</Button>
        </div>
      </div>
      <div className="stats grid gap-3 grid-cols-3">
        <div><BusFront /><strong>{published}</strong>Published routes</div>
        <div><FilePenLine /><strong>{drafts}</strong>Drafts</div>
        <div><MapPin /><strong>{options}</strong>Public boarding options</div>
      </div>
      {receipt && <p className="import-receipt" role="status">{receipt}</p>}
      {!!previews.length && <div className="import-receipt flex flex-wrap gap-2 items-center">
        <span role="status">GeoJSON · {previews.length} {previews.length === 1 ? "direction" : "directions"} in this tab.
          Save each draft before reloading.</span>
        <Button className="admin-button" size="sm" onPress={() => setPreviews([])}>Clear preview</Button>
        <div className="flex gap-2 flex-wrap w-full">
          {previews.map((draft) => {
            const route = routes.find(({ code }) => code === draft.code);
            const saved = route?.directions.some(({ label }) => label === draft.label);
            return <Button key={`${draft.code}/${draft.label}`} className="admin-button" size="sm"
              isDisabled={!route || saved} onPress={() => route && setEditor({ route, reference: { draft } })}>
              {draft.code} · {draft.label}{saved ? " · Already saved" : ""}
            </Button>;
          })}
        </div>
      </div>}
      <section className="directory">
        <div className="directory-bar flex items-center justify-between gap-3 flex-wrap">
          <h2>Routes ({visible.length})</h2>
          {!!lugarRoutes.length && <Button className="admin-button" variant="outline"
            aria-pressed={source === "lugar"} onPress={() => setSource(source === "lugar" ? null : "lugar")}>
            Lugar.ph ({lugarRoutes.length})
          </Button>}
          {!!osmRoutes.length && <Button className="admin-button" variant="outline"
            aria-pressed={source === "osm"} onPress={() => setSource(source === "osm" ? null : "osm")}>
            OpenStreetMap ({osmRoutes.length})
          </Button>}
          <TextField aria-label="Search routes" value={search} onChange={setSearch}>
            <Search size={17} />
            <Input placeholder="Code, name or destination" />
          </TextField>
        </div>
        {!visible.length && <div className="text-center py-12 px-5">
          <BusFront size={36} className="mx-auto mb-3" />
          <h2>{routes.length ? "No matching routes" : "No routes yet"}</h2>
          <p>{routes.length ? "Try another code, name or destination." : "Create a draft to start the Mandaue inventory."}</p>
        </div>}
        {visible.map((route) => (
          <details key={route.code}>
            <summary className="flex items-center gap-3">
              <span className="route-code">{route.code}</span>
              <strong className="flex-1">{route.name}</strong>
              <span className={route.published ? "live" : ""}>
                {route.published ? "Published" : !route.verifiedOn ? "Draft" : route.active ? "No public stops" : "Inactive"}
              </span>
              <ChevronDown size={18} />
            </summary>
            <div className="route-detail">
              <p>Source · {route.source}</p>
              <p>{route.verifiedOn ? `Verified on ${route.verifiedOn}` : "Awaiting verification"}</p>
              {!route.directions.length && <p>No directions recorded.</p>}
              {route.directions.map((direction) => (
                <div key={direction.id} className="my-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2>{direction.label} → {direction.destination}</h2>
                    <span className="admin-access">
                      {direction.publicStops ? `${direction.publicStops} public` : "Unpublished"}
                    </span>
                    <Button className="admin-button" variant="outline" size="sm"
                      isDisabled={direction.needsDetails}
                      onPress={() => setReviewId(direction.id)}>
                      <ShieldCheck size={16} /> Review
                    </Button>
                    <Button className="admin-button" variant="outline" size="sm"
                      onPress={() => setEditor({ route, id: direction.id })}>
                      <MapPin size={16} /> Edit map
                    </Button>
                  </div>
                  {direction.needsDetails &&
                    <p>Edit the map to replace the imported label, confirm the destination and check boarding points and sides.</p>}
                  <ol className="list-decimal pl-5">
                    {direction.boardings.map(({ point }, index) => (
                      <li key={index}>{point.name} · {point.boardingSide}</li>
                    ))}
                  </ol>
                </div>
              ))}
              <div className="flex flex-wrap gap-3 mt-4">
                <Button className="admin-button" variant="outline" onPress={() => setChange({ action: "edit", route })}>
                  <Pencil size={16} /> Edit details
                </Button>
                <Button className="admin-button" variant="outline" onPress={() => setEditor({ route })}>
                  <Plus size={16} /> Add direction
                </Button>
                {snapshot.codes.includes(route.code) && <JTransitReference code={route.code}
                  onMap={(reference) => setEditor({ route, reference })} />}
                {route.active && <Button className="admin-button" variant="outline"
                  onPress={() => setChange({ action: "deactivate", route })}>
                  <CirclePause size={16} /> Deactivate
                </Button>}
              </div>
            </div>
          </details>
        ))}
      </section>
      {change && <RouteForm change={change} close={() => setChange(null)} />}
    </div>
  );
}
