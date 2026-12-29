"use client";

import { Button, Modal } from "@heroui/react";
import { CircleHelp, ListOrdered, Map, Moon, Sun } from "lucide-react";
import Link from "next/link";

function toggleTheme() {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === "dark" :
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
}

export function HeaderActions({ directory = false, demo = false }: { directory?: boolean; demo?: boolean }) {
  return (
    <div className="ml-auto flex items-center gap-2">
      <Link className="route-nav flex items-center gap-1.5" href={directory ? "/" : "/routes"} prefetch={false}>
        {directory ? <><Map size={18} /> Route finder</> : <><ListOrdered size={18} /> Routes</>}
      </Link>
      {!directory && <Modal>
        <Button variant="ghost" className="help" aria-label="How it works">
          <CircleHelp size={19} /><span>How it works</span>
        </Button>
        <Modal.Backdrop>
          <Modal.Container placement="center" size="sm">
            <Modal.Dialog className="guide">
              <Modal.CloseTrigger />
              <Modal.Header><Modal.Heading>How it works</Modal.Heading></Modal.Header>
              <Modal.Body>
                <ol className="list-decimal pl-5 space-y-3">
                  <li>Share your current location or choose a starting point on the map.</li>
                  {!demo && <li>Choose Add destination to search mapped stops or drop a second pin. Direct routes must pass near both points in travel order.</li>}
                  <li>Pick a search radius. Distances are straight lines to stops or route paths, so walking may take longer.</li>
                  <li>Select a route to see its path. Verified results include the boarding side and can be filtered by destination.</li>
                </ol>
                <p>{demo ? "This local test uses unverified stops. Do not rely on these results for travel."
                  : "Both GPS and map pins can show unverified suggestions from Lugar.ph and OpenStreetMap. Confirm where to board locally."}</p>
              </Modal.Body>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>}
      <Button isIconOnly variant="ghost" className="theme" aria-label="Switch color theme" onPress={toggleTheme}>
        <Sun size={19} className="sun" /><Moon size={19} className="moon" />
      </Button>
    </div>
  );
}
