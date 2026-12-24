"use client";

import { Button, Modal } from "@heroui/react";
import { CircleHelp, Moon, Sun } from "lucide-react";

function toggleTheme() {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === "dark" :
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
}

export function HeaderActions() {
  return (
    <div className="ml-auto flex items-center gap-2">
      <Modal>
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
                  <li>Pick a search radius. Distances are straight lines to verified boarding points, so walking may take longer.</li>
                  <li>Filter by destination or select any result to see the boarding side and full route in that direction.</li>
                </ol>
                <p>Coverage starts in Mandaue City. Only locally verified routes appear.</p>
              </Modal.Body>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
      <Button isIconOnly variant="ghost" className="theme" aria-label="Switch color theme" onPress={toggleTheme}>
        <Sun size={19} className="sun" /><Moon size={19} className="moon" />
      </Button>
    </div>
  );
}
