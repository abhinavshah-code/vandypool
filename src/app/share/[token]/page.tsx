import { createClient } from "@/lib/supabase/server";
import { formatDay, formatTime } from "@/lib/time";
import { spotById } from "@/lib/spots";
import { RIDE_TYPES } from "@/lib/rides";

export const metadata = { title: "Shared ride · VandyPool", robots: { index: false } };

type Shared = {
  rider: string;
  direction: string;
  leave_at: string;
  spot_id: string;
  ride_type: string | null;
  riders: string[];
  here_at: string | null;
};

/** Read-only view of someone's ride, for a friend or parent with the link. */
export default async function SharedTripPage({ params }: PageProps<"/share/[token]">) {
  const { token } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("shared_trip", { p_token: token }).maybeSingle<Shared>();

  if (!data) {
    return (
      <main className="flex flex-1 flex-col gap-3 px-6 py-10">
        <h1 className="text-2xl font-bold text-navy">Link expired</h1>
        <p className="text-muted">This ride is over, or the rider changed groups.</p>
      </main>
    );
  }
  const toBna = data.direction === "to_bna";
  const spot = spotById(data.spot_id);
  return (
    <main className="flex flex-1 flex-col gap-4 px-6 py-10">
      <p className="text-sm font-semibold text-muted">VandyPool shared ride</p>
      <h1 className="text-2xl font-bold text-navy">
        {data.rider} is riding {toBna ? "to" : "from"} BNA
      </h1>
      <ul className="card flex flex-col gap-2">
        <li>{formatDay(data.leave_at)}, {toBna ? "leaving" : "meeting at pickup"} at {formatTime(data.leave_at)}</li>
        <li>{toBna ? `Meeting at ${spot?.name} on campus` : `Going to ${spot?.name} on campus`}</li>
        {data.ride_type && <li>Ride: {RIDE_TYPES.find((r) => r.id === data.ride_type)?.examples}</li>}
        <li>Riders: {data.riders.join(", ")}</li>
        <li>{data.here_at ? `Checked in at the meet-up spot at ${formatTime(data.here_at)}` : "Not checked in yet"}</li>
      </ul>
      <p className="text-sm text-muted">All riders are verified Vanderbilt students.</p>
    </main>
  );
}
