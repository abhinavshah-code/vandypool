"use server";

import { redirect } from "next/navigation";
import { createClient, getUserId } from "@/lib/supabase/server";
import { CLASS_YEARS, GENDERS, normalizePhone } from "@/lib/constants";

export type ProfileFormState = { error?: string; saved?: boolean };

export async function saveProfile(
  _prev: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const userId = await getUserId();
  if (!userId) redirect("/");

  const firstName = String(formData.get("first_name") ?? "").trim();
  const lastInitial = String(formData.get("last_initial") ?? "").trim().slice(0, 1).toUpperCase();
  const classYear = String(formData.get("class_year") ?? "");
  const phoneRaw = String(formData.get("phone") ?? "");
  const venmo = String(formData.get("venmo") ?? "").trim().replace(/^@/, "");
  const gender = String(formData.get("gender") ?? "");
  const photoPath = String(formData.get("photo_path") ?? "") || null;
  const agreed = formData.get("agree") === "on";
  const isFirstTime = formData.get("first_time") === "1";

  if (!firstName) return { error: "Add your first name." };
  if (!/^[A-Z]$/.test(lastInitial)) return { error: "Add the first letter of your last name." };
  const phone = normalizePhone(phoneRaw);
  if (!phone) return { error: "Enter a 10-digit US phone number." };
  if (venmo && !/^[A-Za-z0-9_-]{5,30}$/.test(venmo))
    return { error: "That doesn't look like a Venmo username (5 to 30 letters, numbers, - or _)." };
  if (classYear && !CLASS_YEARS.some((c) => c.value === classYear))
    return { error: "Pick a class year from the list." };
  if (gender && !GENDERS.some((g) => g.value === gender)) return { error: "Pick from the list." };
  if (photoPath && !photoPath.startsWith(`${userId}/`)) return { error: "Photo upload failed." };
  if (isFirstTime && !agreed) return { error: "Please agree to the rider policy to continue." };

  const supabase = await createClient();
  const now = new Date().toISOString();

  const { error: profileError } = await supabase.from("profiles").upsert({
    id: userId,
    first_name: firstName,
    last_initial: lastInitial,
    class_year: classYear || null,
    photo_path: photoPath,
    updated_at: now,
  });
  if (profileError) return { error: profileError.message };

  const privateRow: Record<string, unknown> = {
    id: userId,
    phone,
    venmo: venmo || null,
    gender: gender || null,
    updated_at: now,
  };
  if (agreed) privateRow.agreed_policy_at = now;
  const { error: privateError } = await supabase.from("private_profiles").upsert(privateRow);
  if (privateError) return { error: privateError.message };

  if (isFirstTime) redirect("/home");
  return { saved: true };
}
