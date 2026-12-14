"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient, getUserId } from "@/lib/supabase/server";
import { RIDE_TYPES } from "@/lib/rides";
import { notifyGroup } from "@/lib/notify";

async function rpc(fn: string, args: Record<string, unknown>) {
  const userId = await getUserId();
  if (!userId) redirect("/");
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  return { userId, error: error?.message };
}

function back(groupId: string, error?: string) {
  revalidatePath(`/groups/${groupId}`);
  if (error) redirect(`/groups/${groupId}?error=${encodeURIComponent(error)}`);
}

export async function markHere(formData: FormData) {
  const groupId = String(formData.get("group_id"));
  const { error } = await rpc("mark_here", { p_group: groupId });
  back(groupId, error);
}

export async function leaveGroup(formData: FormData) {
  const groupId = String(formData.get("group_id"));
  const tripId = String(formData.get("trip_id"));
  const userId = await getUserId();
  if (!userId) redirect("/");
  const supabase = await createClient();
  const { data: me } = await supabase.from("profiles").select("first_name, last_initial").eq("id", userId).single();
  const { error } = await supabase.rpc("leave_group", { p_trip: tripId });
  if (error) back(groupId, error.message);
  after(() => notifyGroup(groupId, {
    except: userId,
    subject: "Someone left your VandyPool ride",
    text: `${me?.first_name} ${me?.last_initial}. left your ride group. Check the group page in case the ride type or cost changed.`,
    path: `/groups/${groupId}`,
  }));
  revalidatePath("/home");
  redirect(`/trips/${tripId}`);
}

export async function handOff(formData: FormData) {
  const groupId = String(formData.get("group_id"));
  const { error } = await rpc("hand_off_booker", {
    p_group: groupId,
    p_user: String(formData.get("user_id")),
  });
  back(groupId, error);
}

function parseMoney(v: FormDataEntryValue | null) {
  const s = String(v ?? "").replace(/[$,\s]/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 && n < 2000 ? Math.round(n * 100) / 100 : NaN;
}

export async function setQuotes(formData: FormData) {
  const groupId = String(formData.get("group_id"));
  const rideType = String(formData.get("ride_type"));
  const uber = parseMoney(formData.get("uber"));
  const lyft = parseMoney(formData.get("lyft"));
  if (!RIDE_TYPES.some((r) => r.id === rideType)) return back(groupId, "Pick a ride type.");
  if (Number.isNaN(uber) || Number.isNaN(lyft)) return back(groupId, "Enter prices like 34.50.");
  if (uber === null && lyft === null) return back(groupId, "Enter at least one price.");
  const { error } = await rpc("set_quotes", { p_group: groupId, p_ride_type: rideType, p_uber: uber, p_lyft: lyft });
  back(groupId, error);
}

export async function saveReceipt(groupId: string, path: string, totalInput: string) {
  const total = parseMoney(totalInput);
  if (total === null || Number.isNaN(total)) return { error: "Enter the total, like 35.10." };
  const { userId, error } = await rpc("set_receipt", { p_group: groupId, p_path: path, p_total: total });
  if (error) return { error };
  await notifyGroup(groupId, {
    except: userId,
    subject: "Your VandyPool fare is ready to split",
    text: `The receipt is in: $${total.toFixed(2)} total. Open the group page to see your share and pay the booker.`,
    path: `/groups/${groupId}`,
  });
  revalidatePath(`/groups/${groupId}`);
  return {};
}

export async function flagReceipt(formData: FormData) {
  const groupId = String(formData.get("group_id"));
  const { error } = await rpc("flag_receipt", { p_group: groupId, p_flag: formData.get("flag") === "1" });
  back(groupId, error);
}

export async function markPaid(formData: FormData) {
  const groupId = String(formData.get("group_id"));
  const { error } = await rpc("mark_paid", { p_group: groupId, p_paid: formData.get("paid") === "1" });
  back(groupId, error);
}

const REASONS = ["no_show", "unsafe", "harassment", "payment", "fake_profile", "other"];

export async function reportOrBlock(formData: FormData) {
  const groupId = String(formData.get("group_id"));
  const reported = String(formData.get("user_id"));
  const reason = String(formData.get("reason") ?? "");
  const details = String(formData.get("details") ?? "").slice(0, 2000);
  const block = formData.get("block") === "on";
  const userId = await getUserId();
  if (!userId) redirect("/");
  if (reported === userId) redirect(`/groups/${groupId}`);
  const supabase = await createClient();

  if (reason) {
    if (!REASONS.includes(reason)) redirect(`/groups/${groupId}/report?error=Pick+a+reason`);
    const { error } = await supabase
      .from("reports")
      .insert({ reporter: userId, reported, group_id: groupId, reason, details: details || null });
    if (error) redirect(`/groups/${groupId}/report?error=${encodeURIComponent(error.message)}`);
  }
  if (block) {
    await supabase.from("blocks").upsert({ blocker: userId, blocked: reported });
  }
  redirect(`/groups/${groupId}?notice=${encodeURIComponent(
    block
      ? "Blocked. You won't be matched with them again. If they're in this group, you can leave it below."
      : "Thanks, your report was sent.",
  )}`);
}
