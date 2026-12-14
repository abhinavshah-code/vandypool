"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { CLASS_YEARS, GENDERS } from "@/lib/constants";
import { previewFilters, saveFilters, type FilterState } from "../../actions";

export function FiltersForm({
  tripId,
  initialGender,
  initialYears,
  myGender: initialMyGender,
}: {
  tripId: string;
  initialGender: string;
  initialYears: string[];
  myGender: string;
}) {
  const [state, formAction, pending] = useActionState<FilterState, FormData>(saveFilters, {});
  const [gender, setGender] = useState(initialGender);
  const [years, setYears] = useState<string[]>(initialYears);
  const [myGender, setMyGender] = useState(initialMyGender);
  const [counts, setCounts] = useState<{ total: number; kept: number } | null>(null);

  useEffect(() => {
    let stale = false;
    previewFilters(tripId, gender, years).then((c) => {
      if (!stale) setCounts(c);
    });
    return () => {
      stale = true;
    };
  }, [tripId, gender, years]);

  const chip = (on: boolean) =>
    `flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm ${
      on ? "border-navy bg-navy text-white" : "border-line-strong bg-white"
    }`;

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="trip_id" value={tripId} />

      <fieldset className="flex flex-col gap-3">
        <legend className="field-label">Gender</legend>
        <div className="flex flex-wrap gap-2">
          {[
            ["any", "Anyone"],
            ["women", "Women only"],
            ["men", "Men only"],
          ].map(([v, label]) => (
            <label key={v} className={chip(gender === v)}>
              <input type="radio" name="filter_gender" value={v} checked={gender === v}
                onChange={() => setGender(v)} className="sr-only" />
              {label}
            </label>
          ))}
        </div>
        {gender !== "any" && (
          <div>
            <label htmlFor="my_gender" className="field-label">Your gender (needed to use this filter)</label>
            <select id="my_gender" name="my_gender" className="field-input" required
              value={myGender} onChange={(e) => setMyGender(e.target.value)}>
              <option value="">Choose…</option>
              {GENDERS.map((g) => (
                <option key={g.value} value={g.value}>{g.label}</option>
              ))}
            </select>
            <p className="hint">Never shown on your profile. Only used for matching.</p>
          </div>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="field-label">Class year</legend>
        <div className="flex flex-wrap gap-2">
          <label className={chip(years.length === 0)}>
            <input type="checkbox" checked={years.length === 0} onChange={() => setYears([])} className="sr-only" />
            Any year
          </label>
          {CLASS_YEARS.map((c) => {
            const on = years.includes(c.value);
            return (
              <label key={c.value} className={chip(on)}>
                <input type="checkbox" name="filter_years" value={c.value} checked={on} className="sr-only"
                  onChange={() => setYears(on ? years.filter((y) => y !== c.value) : [...years, c.value])} />
                {c.value === "grad" ? "Grad" : c.label}
              </label>
            );
          })}
        </div>
        <p className="hint">Students who haven&apos;t added a class year won&apos;t match a class-year filter.</p>
      </fieldset>

      <p className="rounded-lg bg-navy/5 p-3 text-sm">
        Filters work both ways: you only match with people whose filters include you too.
      </p>

      {counts && (
        <p className="text-center font-semibold" aria-live="polite">
          With these filters: {counts.kept} of {counts.total} {counts.total === 1 ? "match" : "matches"} for your trip
        </p>
      )}

      {state.error && <p className="text-sm text-red-700" role="alert">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Show matches"}</button>
      <Link href={`/trips/${tripId}`} className="text-center text-sm text-navy underline">Back without saving</Link>
    </form>
  );
}
