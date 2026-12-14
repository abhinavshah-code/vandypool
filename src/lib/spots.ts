// Campus meet-up spots shown on the map. Coordinates are approximate:
// check each pin on the map and adjust before launch.
// The ids are stored on trips, so don't rename an id once people use it.
export const MEET_SPOTS = [
  { id: "commons", name: "Commons Center", detail: "Main entrance", lat: 36.1416, lng: -86.7968 },
  { id: "sarratt-rand", name: "Sarratt / Rand", detail: "Rand Wallace entrance", lat: 36.1466, lng: -86.8031 },
  { id: "kissam", name: "Kissam", detail: "West End Ave side", lat: 36.1497, lng: -86.8008 },
  { id: "branscomb", name: "Branscomb", detail: "Vanderbilt Place side", lat: 36.1437, lng: -86.8057 },
] as const;

export type SpotId = (typeof MEET_SPOTS)[number]["id"];

export const CAMPUS_CENTER = { lat: 36.1455, lng: -86.8015 };

export function spotById(id: string) {
  return MEET_SPOTS.find((s) => s.id === id);
}

export function spotName(id: string) {
  return spotById(id)?.name ?? "Campus";
}

/** Google Maps walking directions to a spot. */
export function directionsUrl(id: string) {
  const s = spotById(id);
  if (!s) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}&travelmode=walking`;
}
