import { estEach, recommendRide, type RideType } from "./rides";

export type MatchRow = {
  group_id: string;
  window_start: string;
  window_end: string;
  overlap_minutes: number;
  spot_id: string;
  people: number;
  bags: number;
  members: { first_name: string; last_initial: string; photo_path: string | null; party_size: number }[];
};

export type MyTrip = { party_size: number; bags: number; spot_id: string };

export type RankedMatch = MatchRow & {
  totalPeople: number;
  ride: RideType;
  estEach: number;
  sameSpot: boolean;
};

/**
 * Ranks matches: bigger time overlap first (in 30-minute steps, so small
 * differences don't drown out the rest), then same meet-up spot, then groups
 * that already have more people, then lowest estimated cost per person.
 */
export function rankMatches(rows: MatchRow[], trip: MyTrip): RankedMatch[] {
  return rows
    .map((r) => {
      const totalPeople = r.people + trip.party_size;
      const ride = recommendRide(totalPeople, r.bags + trip.bags)!;
      return {
        ...r,
        totalPeople,
        ride,
        estEach: estEach(ride.estFare, totalPeople),
        sameSpot: r.spot_id === trip.spot_id,
      };
    })
    .filter((m) => m.ride)
    .sort(
      (a, b) =>
        Math.floor(b.overlap_minutes / 30) - Math.floor(a.overlap_minutes / 30) ||
        Number(b.sameSpot) - Number(a.sameSpot) ||
        b.people - a.people ||
        a.estEach - b.estEach,
    );
}

/** What riding alone would cost, for comparison. */
export function aloneCost(trip: MyTrip) {
  const ride = recommendRide(trip.party_size, trip.bags);
  return ride ? estEach(ride.estFare, trip.party_size) : null;
}

export function names(members: MatchRow["members"]) {
  const list = members.map((m) =>
    m.party_size > 1
      ? `${m.first_name} ${m.last_initial}. +${m.party_size - 1}`
      : `${m.first_name} ${m.last_initial}.`,
  );
  if (list.length <= 1) return list.join("");
  return `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}
