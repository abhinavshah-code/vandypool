import "server-only";
import { createAdminClient } from "./supabase/admin";

// Email and text alerts.
// Email: Resend (RESEND_API_KEY, EMAIL_FROM).
// Texts: Twilio (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM).
// Whichever isn't configured is skipped, so the app works without them.

export type Alert = {
  subject: string;
  text: string;
  /** Page in the app to link to, e.g. /groups/123 */
  path: string;
};

function appUrl(path: string) {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  return new URL(path, base).toString();
}

async function sendEmail(to: string, alert: Alert) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) return;
  const link = appUrl(alert.path);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to,
      subject: alert.subject,
      text: `${alert.text}\n\n${link}\n\nVandyPool`,
    }),
  });
  if (!res.ok) console.error("Email failed", res.status, await res.text());
}

async function sendText(to: string, alert: Alert) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM;
  if (!sid || !token || !from) return;
  const body = new URLSearchParams({
    To: to,
    From: from,
    Body: `VandyPool: ${alert.text} ${appUrl(alert.path)} Reply STOP to opt out.`,
  });
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  if (!res.ok) console.error("Text failed", res.status, await res.text());
}

/** Sends an alert to each user by email and text. Never throws. */
export async function notifyUsers(userIds: string[], alert: Alert) {
  const admin = createAdminClient();
  if (!admin || userIds.length === 0) return;
  try {
    const { data: privates } = await admin
      .from("private_profiles")
      .select("id, phone")
      .in("id", userIds);
    await Promise.allSettled(
      userIds.map(async (id) => {
        const { data } = await admin.auth.admin.getUserById(id);
        const email = data.user?.email;
        const phone = privates?.find((p) => p.id === id)?.phone;
        await Promise.allSettled([
          email ? sendEmail(email, alert) : null,
          phone ? sendText(phone, alert) : null,
        ]);
      }),
    );
  } catch (e) {
    console.error("Alert failed", e);
  }
}

/** Alerts everyone in a group, except one person (usually whoever acted). */
export async function notifyGroup(groupId: string, alert: Alert & { except?: string }) {
  const admin = createAdminClient();
  if (!admin) return;
  const { data } = await admin.from("group_members").select("user_id").eq("group_id", groupId);
  const ids = (data ?? []).map((m) => m.user_id).filter((id) => id !== alert.except);
  await notifyUsers(ids, alert);
}
