"use client";

import { useState } from "react";

/** Shares a read-only link to your ride with a friend or parent. */
export function ShareButton({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = `${window.location.origin}/share/${token}`;
    const text = "Here are the details of my VandyPool ride to/from the airport.";
    if (navigator.share) {
      try {
        await navigator.share({ title: "My VandyPool ride", text, url });
        return;
      } catch {
        // Cancelled, or not allowed: fall back to copying.
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  return (
    <button type="button" onClick={share} className="text-navy underline">
      {copied ? "Link copied" : "Share trip with a friend"}
    </button>
  );
}
