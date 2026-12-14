"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { saveReceipt } from "../actions";

/** For the booker, after the ride: upload the receipt screenshot and total. */
export function ReceiptUpload({ groupId, hasReceipt }: { groupId: string; hasReceipt: boolean }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [total, setTotal] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setError("Add a screenshot of the receipt.");
    if (file.size > 10 * 1024 * 1024) return setError("Screenshot must be under 10 MB.");
    setBusy(true);
    setError(null);
    const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z]/g, "") || "jpg";
    const path = `${groupId}/receipt-${Date.now()}.${ext}`;
    const { error: upErr } = await createClient()
      .storage.from("receipts")
      .upload(path, file, { contentType: file.type });
    if (upErr) {
      setBusy(false);
      return setError(upErr.message);
    }
    const res = await saveReceipt(groupId, path, total);
    setBusy(false);
    if (res.error) return setError(res.error);
    setFile(null);
    setTotal("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 border-t border-line pt-3">
      <p className="text-sm font-semibold">{hasReceipt ? "Replace the receipt" : "Upload the receipt"}</p>
      <label className="btn-secondary cursor-pointer">
        {file ? file.name : "Choose screenshot"}
        <input type="file" accept="image/*" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <div>
        <label htmlFor="total" className="field-label">Total including tip</label>
        <input id="total" inputMode="decimal" className="field-input" placeholder="$35.10"
          value={total} onChange={(e) => setTotal(e.target.value)} required />
      </div>
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      <button className="btn-primary" disabled={busy}>{busy ? "Uploading…" : "Split the fare"}</button>
    </form>
  );
}
