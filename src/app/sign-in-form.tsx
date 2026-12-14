"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { isVanderbiltEmail } from "@/lib/constants";

export function SignInForm() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const clean = email.trim().toLowerCase();
    if (!isVanderbiltEmail(clean)) {
      setError("Use your @vanderbilt.edu email address.");
      return;
    }
    setBusy(true);
    const { error } = await createClient().auth.signInWithOtp({
      email: clean,
      options: { shouldCreateUser: true, emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    setEmail(clean);
    setStep("code");
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const { error } = await createClient().auth.verifyOtp({
      email,
      token: code.trim(),
      type: "email",
    });
    setBusy(false);
    if (error) {
      setError("That code didn't work. Check it, or send a new one.");
      return;
    }
    router.replace("/home");
    router.refresh();
  }

  if (step === "code") {
    return (
      <form onSubmit={verifyCode} className="flex flex-col gap-4">
        <div>
          <p className="mb-3 rounded-lg bg-navy/5 p-3 text-sm">
            We emailed {email}. Open the email on this device and tap <b>Sign in</b>, or type the
            code below if the email shows one. Check your spam folder too.
          </p>
          <label htmlFor="code" className="field-label">
            Code from the email
          </label>
          <input
            id="code"
            className="field-input text-center text-2xl tracking-[0.5em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6,8}"
            maxLength={8}
            required
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
        </div>
        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
        <button className="btn-primary" disabled={busy || code.length < 6}>
          {busy ? "Checking…" : "Sign in"}
        </button>
        <button
          type="button"
          className="text-sm text-navy underline"
          onClick={() => {
            setStep("email");
            setCode("");
            setError(null);
          }}
        >
          Use a different email or resend the code
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={sendCode} className="flex flex-col gap-4">
      <div>
        <label htmlFor="email" className="field-label">
          Vanderbilt email
        </label>
        <input
          id="email"
          type="email"
          className="field-input"
          placeholder="first.last@vanderbilt.edu"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <p className="hint">
          Only @vanderbilt.edu addresses can join. We email you a sign-in link, no password needed.
        </p>
      </div>
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      <button className="btn-primary" disabled={busy}>
        {busy ? "Sending…" : "Send me a code"}
      </button>
    </form>
  );
}
