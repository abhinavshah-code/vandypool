"use server";

import { redirect } from "next/navigation";
import { createClient, getUserId } from "@/lib/supabase/server";
import { CLASS_YEARS, GENDERS, PAY_METHODS, normalizePayHandle, normalizePhone } from "@/lib/constants";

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
  const payMethod = String(formData.get("pay_method") ?? "venmo");
  const payInput = String(formData.get("pay_handle") ?? "").trim();
  const gender = String(formData.get("gender") ?? "");
  const photoPath = String(formData.get("photo_path") ?? "") || null;
  const agreed = formData.get("agree") === "on";
  const isFirstTime = formData.get("first_time") === "1";

  if (!firstName) return { error: "Add your first name." };
  if (!/^[A-Z]$/.test(lastInitial)) return { error: "Add the first letter of your last name." };
  const phone = normalizePhone(phoneRaw);
  if (!phone) return { error: "Enter a 10-digit US phone number." };
  if (!PAY_METHODS.some((m) => m.value === payMethod)) return { error: "Pick how people pay you." };
  const payHandle = payInput ? normalizePayHandle(payMethod, payInput) : null;
  if (payInput && !payHandle) {
    const msg = {
      venmo: "That doesn't look like a Venmo username (5 to 30 letters, numbers, - or _).",
      zelle: "For Zelle, enter the US phone number or email your Zelle uses.",
      cashapp: "That doesn't look like a $cashtag (letters and numbers, starting with a letter).",
    }[payMethod as "venmo" | "zelle" | "cashapp"];
    return { error: msg };
  }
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
    pay_method: payMethod,
    pay_handle: payHandle,
    gender: gender || null,
    updated_at: now,
  };
  if (agreed) privateRow.agreed_policy_at = now;
  const { error: privateError } = await supabase.from("private_profiles").upsert(privateRow);
  if (privateError) return { error: privateError.message };

  if (isFirstTime) redirect("/home");
  return { saved: true };
}
