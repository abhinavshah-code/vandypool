import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient, getUserId } from "@/lib/supabase/server";
import { formatTime, formatWindow } from "@/lib/time";
import { spotName } from "@/lib/spots";
import { aloneCost, names, rankMatches, type MatchRow } from "@/lib/matching";
import { Avatar } from "@/components/avatar";
import { BottomNav } from "@/components/bottom-nav";
import { cancelTrip, joinGroup } from "../actions";

export const metadata = { title: "Your matches · VandyPool" };

export default async function TripPage({ params, searchParams }: PageProps<"/trips/[id]">) {
  const userId = await getUserId();
  if (!userId) redirect("/");
  const { id } = await params;
  const { error } = await searchParams;
  const supabase = await createClient();

  const { data: trip } = await supabase.from("trips").select("*").eq("id", id).maybeSingle();
  if (!trip) notFound();

  const { data: membership } = await supabase
    .from("group_members")
    .select("group_id")
    .eq("trip_id", id)
    .maybeSingle();
  if (membership) {
    const { count } = await supabase
      .from("group_members")
      .select("*", { count: "exact", head: true })
      .eq("group_id", membership.group_id);
    if ((count ?? 0) > 1) redirect(`/groups/${membership.group_id}`);
  }

  const toBna = trip.direction === "to_bna";
  const activeFilters =
    (trip.filter_gender !== "any" ? 1 : 0) + (trip.filter_years.length > 0 ? 1 : 0);

  if (trip.status === "cancelled") {
    return (
      <main className="flex flex-1 flex-col gap-4 px-6 py-8">
        <h1 className="text-2xl font-bold text-navy">Trip cancelled</h1>
        <Link href="/home" className="btn-secondary">Back to my trips</Link>
      </main>
    );
  }

  const { data: rows } = await supabase.rpc("find_matches", { p_trip: id });
  const matches = rankMatches((rows ?? []) as MatchRow[], trip);
  const alone = aloneCost(trip);

  return (
    <>
      <main className="flex flex-1 flex-col gap-5 px-6 py-8">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-navy">Your matches</h1>
          <Link href={`/trips/${id}/filters`} className="btn-secondary text-sm">
            Filters{activeFilters ? ` · ${activeFilters}` : ""}
          </Link>
        </div>
        <p className="text-sm text-muted">
          Your trip: {toBna ? "Campus → BNA" : "BNA → Campus"} ·{" "}
          {formatWindow(trip.window_start, trip.window_end)} · {trip.party_size}{" "}
          {trip.party_size === 1 ? "person" : "people"}, {trip.bags} {trip.bags === 1 ? "bag" : "bags"}
        </p>
        {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}

        {matches.length === 0 && (
          <div className="card flex flex-col gap-2">
            <h2 className="font-semibold">No matches yet</h2>
            <p className="text-muted">
              Keep your trip posted. When someone with an overlapping time posts, they&apos;ll see you
              and can join your ride.
              {activeFilters > 0 && " Loosening your filters can also help."}
            </p>
          </div>
        )}

        {matches.map((m, i) => (
          <article key={m.group_id} className={`card flex flex-col gap-3 ${i === 0 ? "border-navy" : ""}`}>
            <div className="flex items-center justify-between text-sm">
              {i === 0 ? <span className="font-bold text-navy">BEST MATCH</span> : <span />}
              <span className="text-muted">{m.totalPeople} riders · up to 6</span>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex -space-x-2">
                {m.members.slice(0, 3).map((p, j) => (
                  <Avatar key={j} photoPath={p.photo_path} name={p.first_name + p.last_initial} size={36} />
                ))}
              </div>
              <h2 className="font-semibold">{names(m.members)}</h2>
            </div>
            <ul className="flex flex-col gap-1 text-sm">
              <li>
                {toBna ? "Leave together" : "Meet at pickup"}: {formatTime(m.window_start)}{" "}
                <span className="text-muted">({m.overlap_minutes} min overlap)</span>
              </li>
              <li>
                {toBna ? "Meet at" : "Drop-off"}: {spotName(m.spot_id)}
                {!m.sameSpot && <span className="text-muted"> (yours: {spotName(trip.spot_id)})</span>}
              </li>
              <li>Best ride: {m.ride.name} ({m.ride.examples})</li>
              <li>
                Est. cost: about ${m.estEach} each
                {alone !== null && <span className="text-muted"> (vs. about ${alone} alone)</span>}
              </li>
            </ul>
            <form action={joinGroup}>
              <input type="hidden" name="trip_id" value={id} />
              <input type="hidden" name="group_id" value={m.group_id} />
              <button className={i === 0 ? "btn-primary w-full" : "btn-secondary w-full"}>
                Join this ride
              </button>
            </form>
          </article>
        ))}

        <form action={cancelTrip} className="mt-2">
          <input type="hidden" name="trip_id" value={id} />
          <button className="w-full text-sm text-red-800 underline">Cancel this trip</button>
        </form>
      </main>
      <BottomNav active="trips" />
    </>
  );
}
