"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyGroup, notifyUsers } from "@/lib/notify";
import { formatWindow } from "@/lib/time";
import { revalidatePath } from "next/cache";
import { createClient, getUserId } from "@/lib/supabase/server";
import { nashvilleToDate } from "@/lib/time";
import { spotById } from "@/lib/spots";
import { CLASS_YEARS, GENDERS } from "@/lib/constants";

export type TripFormState = { error?: string };

export async function createTrip(_prev: TripFormState, formData: FormData): Promise<TripFormState> {
  const userId = await getUserId();
  if (!userId) redirect("/");

  const direction = String(formData.get("direction"));
  const date = String(formData.get("date") ?? "");
  const startTime = String(formData.get("start_time") ?? "");
  const endTime = String(formData.get("end_time") ?? "");
  const spotId = String(formData.get("spot_id") ?? "");
  const partySize = Number(formData.get("party_size"));
  const bags = Number(formData.get("bags"));
  const ridePref = String(formData.get("ride_pref"));

  if (direction !== "to_bna" && direction !== "from_bna") return { error: "Pick a direction." };
  const start = nashvilleToDate(date, startTime);
  const end = nashvilleToDate(date, endTime);
  if (!start || !end) return { error: "Pick a date and both times." };
  // A window like 11:30 PM to 12:30 AM runs past midnight.
  if (end <= start) end.setTime(end.getTime() + 24 * 60 * 60 * 1000);
  const hours = (end.getTime() - start.getTime()) / 3_600_000;
  if (hours < 0.25) return { error: "Make your time window at least 15 minutes." };
  if (hours > 8) return { error: "Keep your time window to 8 hours or less." };
  if (start.getTime() < Date.now() - 30 * 60_000) return { error: "That time has already passed." };
  if (start.getTime() > Date.now() + 180 * 24 * 3_600_000)
    return { error: "You can post trips up to 6 months ahead." };
  if (!spotById(spotId)) return { error: "Tap a meet-up spot on the map." };
  if (!Number.isInteger(partySize) || partySize < 1 || partySize > 6)
    return { error: "Groups can be 1 to 6 people." };
  if (!Number.isInteger(bags) || bags < 0 || bags > 12) return { error: "Bags must be 0 to 12." };
  if (ridePref !== "cheapest" && ridePref !== "premium") return { error: "Pick a ride type." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("trips")
    .insert({
      user_id: userId,
      direction,
      window_start: start.toISOString(),
      window_end: end.toISOString(),
      spot_id: spotId,
      party_size: partySize,
      bags,
      ride_pref: ridePref,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  // Let students whose trips match this one know, after the page loads.
  const { data: matches } = await supabase.rpc("find_matches", { p_trip: data.id });
  const groupIds = ((matches ?? []) as { group_id: string }[]).map((m) => m.group_id);
  after(() => alertNewMatch(groupIds, direction, start, end));

  revalidatePath("/home");
  redirect(`/trips/${data.id}`);
}

export async function cancelTrip(formData: FormData) {
  const userId = await getUserId();
  if (!userId) redirect("/");
  const id = String(formData.get("trip_id"));
  const supabase = await createClient();
  const { data: membership } = await supabase
    .from("group_members").select("group_id").eq("trip_id", id).maybeSingle();
  const { data: me } = await supabase.from("profiles").select("first_name, last_initial").eq("id", userId).single();
  await supabase.rpc("cancel_trip", { p_trip: id });
  if (membership) {
    after(() =>
      notifyGroup(membership.group_id, {
        except: userId,
        subject: "Someone left your VandyPool ride",
        text: `${me?.first_name} ${me?.last_initial}. cancelled their trip and left your ride group. Check the group page in case the ride type or cost changed.`,
        path: `/groups/${membership.group_id}`,
      }),
    );
  }
  revalidatePath("/home");
  redirect("/home");
}

export async function joinGroup(formData: FormData) {
  const userId = await getUserId();
  if (!userId) redirect("/");
  const tripId = String(formData.get("trip_id"));
  const groupId = String(formData.get("group_id"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("join_group", { p_trip: tripId, p_group: groupId });
  if (error) redirect(`/trips/${tripId}?error=${encodeURIComponent(error.message)}`);
  const { data: me } = await supabase.from("profiles").select("first_name, last_initial").eq("id", userId).single();
  after(() =>
    notifyGroup(groupId, {
      except: userId,
      subject: "Someone joined your VandyPool ride",
      text: `${me?.first_name} ${me?.last_initial}. joined your ride group. Say hi in the group chat.`,
      path: `/groups/${groupId}`,
    }),
  );
  revalidatePath("/home");
  redirect(`/groups/${groupId}`);
}

export type FilterState = { error?: string };

export async function saveFilters(_prev: FilterState, formData: FormData): Promise<FilterState> {
  const userId = await getUserId();
  if (!userId) redirect("/");
  const tripId = String(formData.get("trip_id"));
  const gender = String(formData.get("filter_gender") ?? "any");
  const years = formData.getAll("filter_years").map(String);
  const myGender = String(formData.get("my_gender") ?? "");
  if (!["any", "women", "men"].includes(gender)) return { error: "Pick a gender option." };
  if (!years.every((y) => CLASS_YEARS.some((c) => c.value === y)))
    return { error: "Pick class years from the list." };

  const supabase = await createClient();
  if (gender !== "any") {
    if (!GENDERS.some((g) => g.value === myGender))
      return { error: "Add your own gender to use the gender filter." };
    const { error } = await supabase
      .from("private_profiles")
      .update({ gender: myGender, updated_at: new Date().toISOString() })
      .eq("id", userId);
    if (error) return { error: error.message };
  }
  const { error } = await supabase
    .from("trips")
    .update({ filter_gender: gender, filter_years: years })
    .eq("id", tripId)
    .eq("user_id", userId);
  if (error) return { error: error.message };
  redirect(`/trips/${tripId}`);
}

/** Used by the filters screen to show "1 of 3 matches" as you change filters. */
export async function previewFilters(tripId: string, gender: string, years: string[]) {
  const supabase = await createClient();
  const { data } = await supabase
    .rpc("count_matches_with_filters", { p_trip: tripId, p_gender: gender, p_years: years })
    .single<{ total: number; kept: number }>();
  return data ?? { total: 0, kept: 0 };
}

/**
 * Tells the owners of trips that are still on their own that a new match was
 * posted. At most one of these alerts per trip every 3 hours.
 */
async function alertNewMatch(groupIds: string[], direction: string, start: Date, end: Date) {
  const admin = createAdminClient();
  if (!admin || groupIds.length === 0) return;
  const { data: members } = await admin
    .from("group_members")
    .select("group_id, user_id, trip_id, trips(match_alerted_at)")
    .in("group_id", groupIds);
  const counts = new Map<string, number>();
  for (const m of members ?? []) counts.set(m.group_id, (counts.get(m.group_id) ?? 0) + 1);
  const cutoff = Date.now() - 3 * 3_600_000;
  const due = (members ?? []).filter((m) => {
    const alerted = (m.trips as unknown as { match_alerted_at: string | null } | null)?.match_alerted_at;
    return counts.get(m.group_id) === 1 && (!alerted || new Date(alerted).getTime() < cutoff);
  });
  if (!due.length) return;
  await notifyUsers(
    due.map((m) => m.user_id),
    {
      subject: "New VandyPool match for your trip",
      text: `Another student is heading ${direction === "to_bna" ? "to" : "from"} BNA around your time (${formatWindow(start, end)}). Take a look at your matches.`,
      path: "/home",
    },
  );
  await admin
    .from("trips")
    .update({ match_alerted_at: new Date().toISOString() })
    .in("id", due.map((m) => m.trip_id));
}
