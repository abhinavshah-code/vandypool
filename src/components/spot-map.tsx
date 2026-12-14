"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import { CAMPUS_CENTER, MEET_SPOTS } from "@/lib/spots";
import type { CircleMarker, Map as LeafletMap } from "leaflet";

/**
 * Campus map with a pin for each meet-up spot. Tap a pin to pick it
 * (when onSelect is given). Uses free OpenStreetMap tiles, no API key.
 */
export function SpotMap({
  selected,
  onSelect,
  only,
  height = 220,
}: {
  selected?: string;
  onSelect?: (id: string) => void;
  /** Show just this one spot (for the group page). */
  only?: string;
  height?: number;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const markers = useRef<Map<string, CircleMarker>>(new Map());
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  });

  useEffect(() => {
    let cancelled = false;
    const markerMap = markers.current;
    import("leaflet").then((L) => {
      if (cancelled || !el.current || map.current) return;
      const spots = only ? MEET_SPOTS.filter((s) => s.id === only) : MEET_SPOTS;
      const center = spots.length === 1 ? spots[0] : CAMPUS_CENTER;
      const m = L.map(el.current, { scrollWheelZoom: false, attributionControl: true }).setView(
        [center.lat, center.lng],
        spots.length === 1 ? 17 : 15,
      );
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(m);
      for (const s of spots) {
        const marker = L.circleMarker([s.lat, s.lng], { radius: 10, weight: 3 })
          .addTo(m)
          .bindTooltip(s.name, { permanent: true, direction: "top", offset: [0, -10] });
        marker.on("click", () => onSelectRef.current?.(s.id));
        markers.current.set(s.id, marker);
      }
      map.current = m;
      paint(selected);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      markerMap.clear();
    };
    // The map is built once; selection changes are painted below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [only]);

  function paint(sel?: string) {
    markers.current.forEach((marker, id) => {
      const on = id === sel;
      marker.setStyle({
        color: "#1f3a5f",
        fillColor: on ? "#1f3a5f" : "#ffffff",
        fillOpacity: 1,
        radius: on ? 12 : 9,
      });
    });
  }

  useEffect(() => {
    paint(selected);
  }, [selected]);

  return (
    <div
      ref={el}
      style={{ height }}
      className="z-0 w-full overflow-hidden rounded-xl border border-line"
      role="img"
      aria-label="Map of campus meet-up spots"
    />
  );
}
