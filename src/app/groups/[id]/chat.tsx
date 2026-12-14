"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatTime } from "@/lib/time";

export type ChatMessage = { id: number; user_id: string; body: string; created_at: string };

export function Chat({
  groupId,
  userId,
  names,
  initial,
}: {
  groupId: string;
  userId: string;
  names: Record<string, string>;
  initial: ChatMessage[];
}) {
  const [messages, setMessages] = useState(initial);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);

  // Live updates: new messages from anyone in the group appear right away.
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`group-${groupId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `group_id=eq.${groupId}` },
        (payload) => {
          const msg = payload.new as ChatMessage;
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [groupId]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setError(null);
    setDraft("");
    const { data, error } = await createClient()
      .from("messages")
      .insert({ group_id: groupId, user_id: userId, body })
      .select("id, user_id, body, created_at")
      .single();
    if (error) {
      setError("Message didn't send. Try again.");
      setDraft(body);
      return;
    }
    setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]));
  }

  return (
    <section className="card flex flex-col gap-3" aria-label="Group chat">
      <h2 className="text-sm font-bold tracking-wide text-muted">GROUP CHAT</h2>
      <ol ref={listRef} className="flex max-h-72 flex-col gap-2 overflow-y-auto" aria-live="polite">
        {messages.length === 0 && (
          <li className="text-sm text-muted">Say hi and confirm the plan: meet-up time, bags, who books.</li>
        )}
        {messages.map((m) => {
          const mine = m.user_id === userId;
          return (
            <li key={m.id} className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${mine ? "self-end bg-navy text-white" : "self-start bg-paper"}`}>
              {!mine && <span className="font-semibold">{names[m.user_id] ?? "Former member"}: </span>}
              {m.body}
              <span className={`ml-2 text-xs ${mine ? "text-white/70" : "text-muted"}`}>{formatTime(m.created_at)}</span>
            </li>
          );
        })}
      </ol>
      <form onSubmit={send} className="flex gap-2">
        <label htmlFor="chat-input" className="sr-only">Message</label>
        <input id="chat-input" className="field-input" placeholder="Message" maxLength={1000}
          value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button className="btn-primary" disabled={!draft.trim()}>Send</button>
      </form>
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
    </section>
  );
}
