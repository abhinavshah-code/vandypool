import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient, getUserId } from "@/lib/supabase/server";
import { BottomNav } from "@/components/bottom-nav";
import { formatWindow, formatTime, formatDay, hoursAgoIso } from "@/lib/time";
import { spotName } from "@/lib/spots";

export const metadata = { title: "Home · VandyPool" };

export default async function HomePage() {
  const userId = await getUserId();
  if (!userId) redirect("/");
  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("first_name")
    .eq("id", userId)
    .maybeSingle();
  if (!profile) redirect("/profile");

  // Your upcoming trips, newest window first, with how many are in each group.
  const { data: trips } = await supabase
    .from("trips")
    .select("id, direction, window_start, window_end, spot_id, bags, party_size")
    .eq("user_id", userId)
    .eq("status", "open")
    .gt("window_end", hoursAgoIso(6))
    .order("window_start");
  const tripIds = (trips ?? []).map((t) => t.id);
  const { data: myMemberships } = tripIds.length
    ? await supabase.from("group_members").select("trip_id, group_id").in("trip_id", tripIds)
    : { data: [] };
  const groupIds = (myMemberships ?? []).map((m) => m.group_id);
  const [{ data: allMembers }, { data: groups }] = groupIds.length
    ? await Promise.all([
        supabase.from("group_members").select("group_id, trip_id").in("group_id", groupIds),
        supabase.from("ride_groups").select("id, window_start, spot_id").in("id", groupIds),
      ])
    : [{ data: [] }, { data: [] }];

  return (
    <>
      <main className="flex flex-1 flex-col gap-6 px-6 py-8">
        <h1 className="text-2xl font-bold text-navy">Hi, {profile.first_name}</h1>
        <section className="card flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Going to the airport?</h2>
          <p className="text-muted">Post your trip and we&apos;ll find students leaving around the same time.</p>
          <div className="grid grid-cols-2 gap-3">
            <Link href="/trips/new?direction=to_bna" className="btn-primary">To BNA</Link>
            <Link href="/trips/new?direction=from_bna" className="btn-secondary">From BNA</Link>
          </div>
        </section>
        <section>
          <h2 className="mb-3 text-lg font-semibold">My trips</h2>
          {(trips ?? []).length === 0 && <p className="text-muted">No trips yet.</p>}
          <ul className="flex flex-col gap-3">
            {(trips ?? []).map((t) => {
              const groupId = myMemberships?.find((m) => m.trip_id === t.id)?.group_id;
              const group = groups?.find((g) => g.id === groupId);
              const riders = allMembers?.filter((m) => m.group_id === groupId).length ?? 1;
              const grouped = riders > 1 && group;
              return (
                <li key={t.id}>
                  <Link href={grouped ? `/groups/${groupId}` : `/trips/${t.id}`} className="card block">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">
                        {t.direction === "to_bna" ? "Campus → BNA" : "BNA → Campus"}
                      </span>
                      <span className={`text-sm font-semibold ${grouped ? "text-green-800" : "text-muted"}`}>
                        {grouped ? `In a group of ${riders}` : "Looking for matches"}
                      </span>
                    </div>
                    <p className="mt-1 text-sm">
                      {grouped
                        ? `${formatDay(group.window_start)} · leave ${formatTime(group.window_start)}`
                        : formatWindow(t.window_start, t.window_end)}
                    </p>
                    <p className="text-sm text-muted">
                      {spotName(grouped ? group.spot_id : t.spot_id)} · {t.bags} {t.bags === 1 ? "bag" : "bags"}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </main>
      <BottomNav active="trips" />
    </>
  );
}
