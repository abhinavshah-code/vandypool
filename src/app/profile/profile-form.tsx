"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { CLASS_YEARS, GENDERS, PAY_METHODS } from "@/lib/constants";
import { Avatar } from "@/components/avatar";
import { saveProfile, type ProfileFormState } from "./actions";

type Initial = {
  first_name: string;
  last_initial: string;
  class_year: string;
  photo_path: string;
  phone: string;
  pay_method: string;
  pay_handle: string;
  gender: string;
};

export function ProfileForm({
  userId,
  firstTime,
  initial,
}: {
  userId: string;
  firstTime: boolean;
  initial: Initial;
}) {
  const [state, formAction, pending] = useActionState<ProfileFormState, FormData>(saveProfile, {});
  const [photoPath, setPhotoPath] = useState(initial.photo_path);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState(initial.pay_method || "venmo");
  const pay = PAY_METHODS.find((m) => m.value === payMethod) ?? PAY_METHODS[0];

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    if (file.size > 5 * 1024 * 1024) {
      setUploadError("Photo must be under 5 MB.");
      return;
    }
    setUploading(true);
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${userId}/avatar-${Date.now()}.${ext}`;
    const { error } = await createClient()
      .storage.from("avatars")
      .upload(path, file, { contentType: file.type, upsert: true });
    setUploading(false);
    if (error) setUploadError(error.message);
    else setPhotoPath(path);
  }

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <input type="hidden" name="photo_path" value={photoPath} />
      <input type="hidden" name="first_time" value={firstTime ? "1" : "0"} />

      <div className="flex items-center gap-4">
        <Avatar photoPath={photoPath} name={initial.first_name || "?"} size={64} />
        <div>
          <label className="btn-secondary cursor-pointer">
            {uploading ? "Uploading…" : photoPath ? "Change photo" : "Add a photo"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={onPhoto}
            />
          </label>
          <p className="hint">Optional. Helps people spot you at pickup.</p>
          {uploadError && <p className="text-sm text-red-700">{uploadError}</p>}
        </div>
      </div>

      <div className="flex gap-3">
        <div className="flex-1">
          <label htmlFor="first_name" className="field-label">First name</label>
          <input id="first_name" name="first_name" className="field-input" required
            maxLength={40} autoComplete="given-name" defaultValue={initial.first_name} />
        </div>
        <div className="w-24">
          <label htmlFor="last_initial" className="field-label">Last initial</label>
          <input id="last_initial" name="last_initial" className="field-input text-center uppercase"
            required maxLength={1} defaultValue={initial.last_initial} />
        </div>
      </div>

      <div>
        <label htmlFor="class_year" className="field-label">Class year (optional)</label>
        <select id="class_year" name="class_year" className="field-input" defaultValue={initial.class_year}>
          <option value="">Prefer not to say</option>
          {CLASS_YEARS.map((c) => (
            <option key={c.value} value={c.value}>{c.label}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="phone" className="field-label">Phone number</label>
        <input id="phone" name="phone" type="tel" className="field-input" required
          autoComplete="tel-national" placeholder="(615) 555-0123" defaultValue={initial.phone} />
        <p className="hint">Only shown to people in your confirmed ride group, and used for text alerts.</p>
      </div>

      <fieldset>
        <legend className="field-label">How people pay you back</legend>
        <div className="mb-2 grid grid-cols-3 gap-2">
          {PAY_METHODS.map((m) => (
            <label key={m.value}
              className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold ${
                payMethod === m.value ? "border-navy bg-navy text-white" : "border-line-strong bg-white"
              }`}>
              <input type="radio" name="pay_method" value={m.value} checked={payMethod === m.value}
                onChange={() => setPayMethod(m.value)} className="sr-only" />
              {m.label}
            </label>
          ))}
        </div>
        <label htmlFor="pay_handle" className="sr-only">{pay.hint}</label>
        <input id="pay_handle" name="pay_handle" className="field-input" placeholder={pay.placeholder}
          defaultValue={payMethod === initial.pay_method ? initial.pay_handle : ""} key={payMethod === initial.pay_method ? "same" : payMethod} />
        <p className="hint">{pay.hint}. So your group can pay you back when you book. Shared only with your group.</p>
      </fieldset>

      <div>
        <label htmlFor="gender" className="field-label">Gender (optional, private)</label>
        <select id="gender" name="gender" className="field-input" defaultValue={initial.gender}>
          <option value="">Skip</option>
          {GENDERS.map((g) => (
            <option key={g.value} value={g.value}>{g.label}</option>
          ))}
        </select>
        <p className="hint">Never shown on your profile. Only needed if you want to use the gender ride filter.</p>
      </div>

      {firstTime && (
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="agree" required className="mt-1 size-5 accent-navy" />
          <span>
            I agree to the{" "}
            <Link href="/policy" target="_blank" className="text-navy underline">rider policy</Link>:
            this app only connects students. The ride, and anything that happens between riders, is
            at my own risk.
          </span>
        </label>
      )}

      {state.error && <p className="text-sm text-red-700" role="alert">{state.error}</p>}
      {state.saved && <p className="text-sm text-green-800" role="status">Saved.</p>}

      <button className="btn-primary" disabled={pending || uploading}>
        {pending ? "Saving…" : firstTime ? "Finish setup" : "Save changes"}
      </button>
    </form>
  );
}
