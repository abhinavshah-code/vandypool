import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyUsers } from "@/lib/notify";
import { formatTime } from "@/lib/time";
import { spotName } from "@/lib/spots";

// Called every 10 minutes by the scheduled GitHub Action in
// .github/workflows/reminders.yml. Sends:
// - a reminder about 2 hours before each group leaves
// - one payment reminder a day after the receipt is uploaded (unless flagged)
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SECRET_KEY not set" }, { status: 500 });

  const now = new Date();
  const inTwoHours = new Date(now.getTime() + 2 * 3_600_000).toISOString();
  let reminders = 0;
  let payments = 0;

  // 1. Leaving in 2 hours or less.
  const { data: soon } = await admin
    .from("ride_groups")
    .select("id, direction, window_start, spot_id, group_members(user_id, reminded_at)")
    .gt("window_start", now.toISOString())
    .lte("window_start", inTwoHours);
  for (const g of soon ?? []) {
    const members = g.group_members as { user_id: string; reminded_at: string | null }[];
    if (members.length < 2) continue;
    const due = members.filter((m) => !m.reminded_at).map((m) => m.user_id);
    if (!due.length) continue;
    const where = g.direction === "to_bna" ? `at ${spotName(g.spot_id)}` : "at the BNA rideshare pickup";
    await notifyUsers(due, {
      subject: `Your VandyPool ride leaves at ${formatTime(g.window_start)}`,
      text: `Reminder: your ride group meets ${where} at ${formatTime(g.window_start)}. Tap "I'm here" when you arrive.`,
      path: `/groups/${g.id}`,
    });
    await admin.from("group_members").update({ reminded_at: now.toISOString() })
      .eq("group_id", g.id).in("user_id", due);
    reminders += due.length;
  }

  // 2. Unpaid a day after the receipt went up.
  const dayAgo = new Date(now.getTime() - 24 * 3_600_000).toISOString();
  const { data: unpaid } = await admin
    .from("ride_groups")
    .select("id, booker_id, receipt_total, group_members(user_id, paid_at, payment_reminded_at)")
    .not("receipt_total", "is", null)
    .is("receipt_flagged_by", null)
    .lte("receipt_at", dayAgo)
    .gte("receipt_at", new Date(now.getTime() - 14 * 24 * 3_600_000).toISOString());
  for (const g of unpaid ?? []) {
    const members = g.group_members as { user_id: string; paid_at: string | null; payment_reminded_at: string | null }[];
    const due = members
      .filter((m) => m.user_id !== g.booker_id && !m.paid_at && !m.payment_reminded_at)
      .map((m) => m.user_id);
    if (!due.length) continue;
    await notifyUsers(due, {
      subject: "Reminder: pay back your VandyPool booker",
      text: "Your share of the airport ride is still unpaid. Open the group page to pay them back.",
      path: `/groups/${g.id}`,
    });
    await admin.from("group_members").update({ payment_reminded_at: now.toISOString() })
      .eq("group_id", g.id).in("user_id", due);
    payments += due.length;
  }

  return NextResponse.json({ reminders, payments });
}
