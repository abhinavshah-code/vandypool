"use client";

import { useActionState, useState } from "react";
import { MEET_SPOTS } from "@/lib/spots";
import { SpotMap } from "@/components/spot-map";
import { createTrip, type TripFormState } from "../actions";

function Stepper({
  label,
  name,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  name: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <div>
      <span className="field-label" id={`${name}-label`}>{label}</span>
      <input type="hidden" name={name} value={value} />
      <div className="flex items-center gap-3" role="group" aria-labelledby={`${name}-label`}>
        <button type="button" className="btn-secondary w-11 px-0" aria-label={`Fewer ${label.toLowerCase()}`}
          disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
        <span className="w-6 text-center text-lg font-semibold" aria-live="polite">{value}</span>
        <button type="button" className="btn-secondary w-11 px-0" aria-label={`More ${label.toLowerCase()}`}
          disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
      </div>
    </div>
  );
}

export function TripForm({
  initialDirection,
  minDate,
}: {
  initialDirection: "to_bna" | "from_bna";
  minDate: string;
}) {
  const [state, formAction, pending] = useActionState<TripFormState, FormData>(createTrip, {});
  const [direction, setDirection] = useState(initialDirection);
  const [spot, setSpot] = useState("");
  const [people, setPeople] = useState(1);
  const [bags, setBags] = useState(1);
  const toBna = direction === "to_bna";

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <input type="hidden" name="direction" value={direction} />
      <input type="hidden" name="spot_id" value={spot} />

      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Direction">
        {(["to_bna", "from_bna"] as const).map((d) => (
          <button key={d} type="button" role="radio" aria-checked={direction === d}
            onClick={() => setDirection(d)}
            className={direction === d ? "btn-primary" : "btn-secondary"}>
            {d === "to_bna" ? "Campus → BNA" : "BNA → Campus"}
          </button>
        ))}
      </div>

      <div>
        <label htmlFor="date" className="field-label">Date</label>
        <input id="date" name="date" type="date" className="field-input" min={minDate} required />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="start_time" className="field-label">
            {toBna ? "Leave after" : "Ready at pickup from"}
          </label>
          <input id="start_time" name="start_time" type="time" step={300} className="field-input" required />
        </div>
        <div>
          <label htmlFor="end_time" className="field-label">No later than</label>
          <input id="end_time" name="end_time" type="time" step={300} className="field-input" required />
        </div>
      </div>
      <p className="hint -mt-3">
        {toBna
          ? "The window when you could leave campus. Wider windows find more matches."
          : "When you'll be at the BNA rideshare pickup area, after you have your bags."}
      </p>

      <fieldset>
        <legend className="field-label">
          {toBna ? "Meet-up spot: tap a pin" : "Drop-off spot on campus: tap a pin"}
        </legend>
        <SpotMap selected={spot} onSelect={setSpot} />
        <div className="mt-3 grid grid-cols-2 gap-2">
          {MEET_SPOTS.map((s) => (
            <label key={s.id}
              className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${
                spot === s.id ? "border-navy bg-navy/5 font-semibold" : "border-line-strong bg-white"
              }`}>
              <input type="radio" name="spot_radio" value={s.id} checked={spot === s.id}
                onChange={() => setSpot(s.id)} className="accent-navy" />
              {s.name}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <Stepper label="People (with you)" name="party_size" value={people} min={1} max={6} onChange={setPeople} />
        <Stepper label="Big bags" name="bags" value={bags} min={0} max={12} onChange={setBags} />
      </div>
      <p className="hint -mt-3">Count yourself plus any friends riding with you. Big bags means checked-size suitcases.</p>

      <fieldset>
        <legend className="field-label">Ride type (Uber or Lyft)</legend>
        <div className="flex flex-col gap-2">
          <label className="flex min-h-11 items-center gap-3 rounded-lg border border-line-strong bg-white px-3">
            <input type="radio" name="ride_pref" value="cheapest" defaultChecked className="accent-navy" />
            Cheapest that fits
          </label>
          <label className="flex min-h-11 items-center gap-3 rounded-lg border border-line-strong bg-white px-3">
            <input type="radio" name="ride_pref" value="premium" className="accent-navy" />
            Include premium (Black, Black SUV)
          </label>
        </div>
      </fieldset>

      {state.error && <p className="text-sm text-red-700" role="alert">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>
        {pending ? "Posting…" : "Find my matches"}
      </button>
    </form>
  );
}
