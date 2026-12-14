// Ride types the app can recommend, cheapest first within each tier.
// Capacities must match public.ride_fits() in the database.
//
// estFare is a typical campus-to-BNA fare in dollars before tip. Update these
// each break: they're only used for the "est." numbers before the booker
// enters real quotes from the Uber and Lyft apps.
export const RIDE_TYPES = [
  { id: "standard", name: "Standard car", examples: "UberX / Lyft", seats: 4, bags: 4, premium: false, estFare: 30 },
  { id: "xl", name: "XL", examples: "UberXL / Lyft XL", seats: 6, bags: 6, premium: false, estFare: 45 },
  { id: "black", name: "Black", examples: "Uber Black / Lyft Black", seats: 4, bags: 4, premium: true, estFare: 75 },
  { id: "black-suv", name: "Black SUV", examples: "Uber Black SUV / Lyft Black XL", seats: 6, bags: 6, premium: true, estFare: 100 },
] as const;

export type RideType = (typeof RIDE_TYPES)[number];

export const MAX_GROUP = 6;

/** The cheapest non-premium ride type that fits everyone and their bags, or null. */
export function recommendRide(people: number, bags: number): RideType | null {
  return RIDE_TYPES.find((r) => !r.premium && r.seats >= people && r.bags >= bags) ?? null;
}

/** Premium types that fit, for groups that opted in. */
export function premiumOptions(people: number, bags: number) {
  return RIDE_TYPES.filter((r) => r.premium && r.seats >= people && r.bags >= bags);
}

export function money(n: number) {
  return `$${n.toFixed(2)}`;
}

/** Whole-dollar estimate per person from an estimated fare. */
export function estEach(fare: number, people: number) {
  return Math.round(fare / Math.max(people, 1));
}
