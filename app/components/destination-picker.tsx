"use client";

import { Button, Input, Modal, TextField } from "@heroui/react";
import { ChevronRight, Flag, MapPinned, X } from "lucide-react";
import { useState } from "react";
import type { Network } from "@/lib/route-suggestions";
import type { Origin } from "./finder";

export type Destination = Origin & { name: string };

export function DestinationPicker({ stops, target, onChange, onPin }: {
  stops?: Network["stops"];
  target: Destination | null;
  onChange: (place: Destination | null) => void;
  onPin: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const matches = stops?.filter(({ name }) => name.toLowerCase().includes(search))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="trip-picker">
      <Modal isOpen={open} onOpenChange={(value) => { setOpen(value); setQuery(""); }}>
        <Button variant="ghost" className="trip-trigger">
          <Flag size={17} />
          <span className="truncate">{target?.name ?? "Add destination"}</span>
          <ChevronRight className="ml-auto" size={17} />
        </Button>
        <Modal.Backdrop>
          <Modal.Container placement="center" size="sm">
            <Modal.Dialog className="guide">
              <Modal.CloseTrigger />
              <Modal.Header><Modal.Heading>Where are you going?</Modal.Heading></Modal.Header>
              <Modal.Body className="gap-3">
                <Button className="secondary" onPress={() => { setOpen(false); onPin(); }}>
                  <MapPinned size={18} /> Pin destination on map
                </Button>
                <p>Or choose a mapped stop. Stop locations are unverified.</p>
                <TextField aria-label="Search mapped stops" value={query} onChange={setQuery}>
                  <Input placeholder="Search stops, e.g. Pacific Mall" />
                </TextField>
                <div className="trip-stops">
                  {!matches?.length && <p>{stops ? "No matching stops. Try a destination pin." : "Stop list unavailable. Use a destination pin."}</p>}
                  {matches?.map(({ name, coordinates: [longitude, latitude], codes }) => (
                    <Button key={`${name}-${longitude}-${latitude}`} variant="ghost" onPress={() => {
                      setOpen(false);
                      onChange({ name, latitude, longitude });
                    }}>
                      <span>{name}<small>{codes.join(" · ")}</small></span><ChevronRight size={16} />
                    </Button>
                  ))}
                </div>
              </Modal.Body>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
      {target && <Button variant="ghost" isIconOnly aria-label="Clear destination" onPress={() => onChange(null)}>
        <X size={18} />
      </Button>}
    </div>
  );
}
