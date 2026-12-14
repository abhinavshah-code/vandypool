import { spotById } from "./spots";

// BNA rideshare area (approximate). Both apps snap to the official pickup zone.
export const BNA = { lat: 36.1263, lng: -86.6774, name: "Nashville International Airport (BNA)" };

type Point = { lat: number; lng: number; name: string };

function ends(direction: string, spotId: string): { from: Point; to: Point } | null {
  const s = spotById(spotId);
  if (!s) return null;
  const campus = { lat: s.lat, lng: s.lng, name: `${s.name}, Vanderbilt` };
  return direction === "to_bna" ? { from: campus, to: BNA } : { from: BNA, to: campus };
}

/** Opens the Uber app (or m.uber.com) with pickup and drop-off filled in. */
export function uberLink(direction: string, spotId: string) {
  const e = ends(direction, spotId);
  if (!e) return "https://m.uber.com/ul/";
  const q = new URLSearchParams({
    action: "setPickup",
    "pickup[latitude]": String(e.from.lat),
    "pickup[longitude]": String(e.from.lng),
    "pickup[nickname]": e.from.name,
    "dropoff[latitude]": String(e.to.lat),
    "dropoff[longitude]": String(e.to.lng),
    "dropoff[nickname]": e.to.name,
  });
  return `https://m.uber.com/ul/?${q}`;
}

/** Opens the Lyft app (or lyft.com) with pickup and destination filled in. */
export function lyftLink(direction: string, spotId: string) {
  const e = ends(direction, spotId);
  if (!e) return "https://lyft.com/ride";
  const q = new URLSearchParams({
    id: "lyft",
    "pickup[latitude]": String(e.from.lat),
    "pickup[longitude]": String(e.from.lng),
    "destination[latitude]": String(e.to.lat),
    "destination[longitude]": String(e.to.lng),
  });
  return `https://lyft.com/ride?${q}`;
}

/** Opens Venmo to pay someone a set amount. */
export function venmoLink(username: string, amount: number, note: string) {
  const q = new URLSearchParams({ txn: "pay", amount: amount.toFixed(2), note });
  return `https://venmo.com/${encodeURIComponent(username)}?${q}`;
}

/** Opens Cash App to pay a cashtag a set amount. */
export function cashAppLink(cashtag: string, amount: number) {
  return "https://cash.app/" + String.fromCharCode(36) + encodeURIComponent(cashtag) + "/" + amount.toFixed(2);
}
