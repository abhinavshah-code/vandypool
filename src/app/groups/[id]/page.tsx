import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient, getUserId } from "@/lib/supabase/server";
import { formatDay, formatTime, isLocked } from "@/lib/time";
import { directionsUrl, spotById } from "@/lib/spots";
import { RIDE_TYPES, money, recommendRide } from "@/lib/rides";
import { cashAppLink, venmoLink } from "@/lib/deeplinks";
import { formatPhone } from "@/lib/constants";
import { Avatar } from "@/components/avatar";
import { BottomNav } from "@/components/bottom-nav";
import { SpotMap } from "@/components/spot-map";
import { Chat, type ChatMessage } from "./chat";
import { PriceCheck } from "./price-check";
import { ReceiptUpload } from "./receipt-upload";
import { ShareButton } from "./share-button";
import { flagReceipt, handOff, leaveGroup, markHere, markPaid } from "../actions";

export const metadata = { title: "Ride group · VandyPool" };

type Member = {
  user_id: string;
  trip_id: string;
  first_name: string;
  last_initial: string;
  photo_path: string | null;
  party_size: number;
  bags: number;
  here_at: string | null;
  paid_at: string | null;
  is_booker: boolean;
  phone: string | null;
  pay_method: "venmo" | "zelle" | "cashapp" | null;
  pay_handle: string | null;
};

function PayButton({
  method,
  handle,
  name,
  amount,
  note,
}: {
  method: "venmo" | "zelle" | "cashapp";
  handle: string;
  name: string;
  amount: number;
  note: string;
}) {
  if (method === "zelle") {
    const shown = handle.startsWith("+1") ? formatPhone(handle) : handle;
    return (
      <div className="rounded-lg bg-navy/5 p-3 text-sm">
        Pay {name} <b>{money(amount)}</b> with <b>Zelle</b> (in your bank&apos;s app) to:{" "}
        <span className="font-semibold">{shown}</span>
      </div>
    );
  }
  const href = method === "cashapp" ? cashAppLink(handle, amount) : venmoLink(handle, amount, note);
  return (
    <a href={href} target="_blank" rel="noreferrer" className="btn-primary">
      Pay {name} {money(amount)} on {method === "cashapp" ? "Cash App" : "Venmo"}
    </a>
  );
}

export default async function GroupPage({ params, searchParams }: PageProps<"/groups/[id]">) {
  const userId = await getUserId();
  if (!userId) redirect("/");
  const { id } = await params;
  const { error, notice } = await searchParams;
  const supabase = await createClient();

  const [{ data: group }, { data: memberRows }, { data: messageRows }, { data: shareToken }] =
    await Promise.all([
      supabase.from("ride_groups").select("*").eq("id", id).maybeSingle(),
      supabase.rpc("group_details", { p_group: id }),
      supabase
        .from("messages")
        .select("id, user_id, body, created_at")
        .eq("group_id", id)
        .order("created_at")
        .limit(200),
      supabase.rpc("my_share_token", { p_group: id }),
    ]);
  if (!group) notFound();
  const members = (memberRows ?? []) as Member[];
  const me = members.find((m) => m.user_id === userId);
  if (!me) notFound();

  const toBna = group.direction === "to_bna";
  const spot = spotById(group.spot_id);
  const people = members.reduce((n, m) => n + m.party_size, 0);
  const bags = members.reduce((n, m) => n + m.bags, 0);
  const recommended = recommendRide(people, bags);
  const booker = members.find((m) => m.is_booker);
  const iAmBooker = booker?.user_id === userId;
  const leaveAt = new Date(group.window_start);
  const confirmed = members.length >= 2 && isLocked(leaveAt);
  const solo = members.length === 1;

  const names = Object.fromEntries(members.map((m) => [m.user_id, `${m.first_name}`]));

  // Price check: cheapest quote per person.
  const quotes = [
    { app: "Uber", price: group.uber_quote as number | null },
    { app: "Lyft", price: group.lyft_quote as number | null },
  ].filter((q) => q.price !== null) as { app: string; price: number }[];
  const cheapest = quotes.length ? quotes.reduce((a, b) => (b.price < a.price ? b : a)) : null;
  const quotedType = RIDE_TYPES.find((r) => r.id === group.ride_type);

  // Fare split: each rider pays for everyone in their party.
  const total = group.receipt_total as number | null;
  const myShare = total ? Math.round(((total * me.party_size) / people) * 100) / 100 : null;
  let receiptUrl: string | null = null;
  if (group.receipt_path) {
    const { data } = await supabase.storage.from("receipts").createSignedUrl(group.receipt_path, 3600);
    receiptUrl = data?.signedUrl ?? null;
  }
  const flagged = Boolean(group.receipt_flagged_by);

  return (
    <>
      <main className="flex flex-1 flex-col gap-5 px-6 py-8">
        <div>
          <h1 className="text-2xl font-bold text-navy">{toBna ? "Ride to BNA" : "Ride from BNA"}</h1>
          <p className="text-muted">
            {formatDay(leaveAt)} · {toBna ? "leave" : "meet at pickup"} {formatTime(leaveAt)}
            {confirmed && <span className="ml-2 font-semibold text-green-800">Ride confirmed</span>}
          </p>
        </div>
        {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
        {notice && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-900" role="status">{notice}</p>}
        {solo && (
          <p className="rounded-lg bg-navy/5 p-3 text-sm">
            It&apos;s just you so far.{" "}
            <Link href={`/trips/${me.trip_id}`} className="font-semibold text-navy underline">See matches</Link>
          </p>
        )}

        <section className="card flex flex-col gap-3">
          {toBna ? (
            <>
              <p>
                <span className="font-semibold">Meet at:</span> {spot?.name}, {spot?.detail}
              </p>
              <SpotMap only={group.spot_id} height={160} />
              {directionsUrl(group.spot_id) && (
                <a href={directionsUrl(group.spot_id)!} target="_blank" rel="noreferrer" className="text-sm text-navy underline">
                  Walking directions
                </a>
              )}
            </>
          ) : (
            <p>
              <span className="font-semibold">Meet at:</span> BNA rideshare pickup area (ground
              transportation level). Drop-off on campus: {spot?.name}.
            </p>
          )}

          <ul className="flex flex-col gap-2">
            {members.map((m) => (
              <li key={m.user_id} className="flex items-center gap-3">
                <Avatar photoPath={m.photo_path} name={m.first_name + m.last_initial} size={36} />
                <div className="flex-1">
                  <p className="font-medium">
                    {m.first_name} {m.last_initial}.{m.party_size > 1 && ` +${m.party_size - 1}`}
                    {m.user_id === userId && <span className="text-muted"> (you)</span>}
                    {m.is_booker && <span className="ml-2 text-xs font-bold text-navy">BOOKS THE RIDE</span>}
                  </p>
                  <p className="text-xs text-muted">
                    {m.bags} {m.bags === 1 ? "bag" : "bags"}
                    {m.here_at && <span className="font-semibold text-green-800"> · here at {formatTime(m.here_at)}</span>}
                    {m.phone && m.user_id !== userId && (
                      <>
                        {" · "}
                        <a href={`tel:${m.phone}`} className="text-navy underline">{formatPhone(m.phone)}</a>
                      </>
                    )}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          {!confirmed && !solo && (
            <p className="text-xs text-muted">
              Phone numbers appear 2 hours before leave time, when the group locks.
            </p>
          )}
          <p className="text-sm">
            {people} {people === 1 ? "rider" : "riders"}, {bags} bags · best fit:{" "}
            <span className="font-semibold">{recommended ? `${recommended.name} (${recommended.examples})` : "too many bags for one car"}</span>
          </p>

          <div className="grid grid-cols-2 gap-2">
            <form action={markHere}>
              <input type="hidden" name="group_id" value={id} />
              <button className="btn-primary w-full" disabled={Boolean(me.here_at)}>
                {me.here_at ? "You're here" : "I'm here"}
              </button>
            </form>
            <form action={leaveGroup}>
              <input type="hidden" name="group_id" value={id} />
              <input type="hidden" name="trip_id" value={me.trip_id} />
              <button className="btn-secondary w-full" disabled={solo}>Leave group</button>
            </form>
          </div>

          {iAmBooker && members.length > 1 && (
            <form action={handOff} className="flex items-end gap-2">
              <input type="hidden" name="group_id" value={id} />
              <div className="flex-1">
                <label htmlFor="handoff" className="field-label text-xs">Hand off booking to</label>
                <select id="handoff" name="user_id" className="field-input">
                  {members.filter((m) => m.user_id !== userId).map((m) => (
                    <option key={m.user_id} value={m.user_id}>{m.first_name} {m.last_initial}.</option>
                  ))}
                </select>
              </div>
              <button className="btn-secondary">Hand off</button>
            </form>
          )}
        </section>

        {!solo && (
          <Chat
            groupId={id}
            userId={userId}
            names={names}
            initial={(messageRows ?? []) as ChatMessage[]}
          />
        )}

        <section className="card flex flex-col gap-3">
          <h2 className="font-semibold">
            Price check
            {group.quoted_at && (
              <span className="font-normal text-muted">
                {" "}({booker?.first_name} entered at {formatTime(group.quoted_at)})
              </span>
            )}
          </h2>
          {quotes.length > 0 && (
            <ul className="flex flex-col gap-1">
              {quotes.map((q) => (
                <li key={q.app} className={`flex justify-between rounded-lg px-3 py-2 ${q === cheapest ? "bg-green-50 font-semibold" : ""}`}>
                  <span>
                    {q.app} {quotedType?.name}{q === cheapest && quotes.length > 1 ? " · cheapest" : ""}
                  </span>
                  <span>{money(q.price)} · {money(q.price / people)} each</span>
                </li>
              ))}
            </ul>
          )}
          {iAmBooker ? (
            <PriceCheck
              groupId={id}
              direction={group.direction}
              spotId={group.spot_id}
              defaultRideType={group.ride_type ?? recommended?.id ?? "standard"}
              people={people}
              bags={bags}
            />
          ) : (
            quotes.length === 0 && (
              <p className="text-sm text-muted">
                About 15 minutes before leaving, {booker?.first_name ?? "the booker"} checks Uber and
                Lyft and enters both prices here.
              </p>
            )
          )}
        </section>

        <section className="card flex flex-col gap-3">
          <h2 className="font-semibold">Fare split</h2>
          {total ? (
            <>
              <p>
                Final receipt: <span className="font-semibold">{money(total)}</span> incl. tip
                {receiptUrl && (
                  <>
                    {" · "}
                    <a href={receiptUrl} target="_blank" rel="noreferrer" className="text-navy underline">View receipt photo</a>
                  </>
                )}
              </p>
              {flagged && (
                <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                  {names[group.receipt_flagged_by] ?? "Someone"} flagged this receipt. Payment reminders
                  are paused until it&apos;s sorted out in chat.
                </p>
              )}
              {iAmBooker ? (
                <ul className="text-sm">
                  {members.filter((m) => m.user_id !== userId).map((m) => (
                    <li key={m.user_id}>
                      {m.first_name} owes you {money((total * m.party_size) / people)}
                      {m.paid_at ? <span className="font-semibold text-green-800"> · paid</span> : ""}
                    </li>
                  ))}
                </ul>
              ) : (
                <>
                  <p className="text-3xl font-bold">{money(myShare!)}</p>
                  {booker?.pay_handle ? (
                    <PayButton
                      method={booker.pay_method ?? "venmo"}
                      handle={booker.pay_handle}
                      name={booker.first_name}
                      amount={myShare!}
                      note={`VandyPool ride ${toBna ? "to" : "from"} BNA ${formatDay(leaveAt)}`}
                    />
                  ) : (
                    <p className="text-sm text-muted">{booker?.first_name} hasn&apos;t added how to pay them. Ask in chat.</p>
                  )}
                  <form action={markPaid}>
                    <input type="hidden" name="group_id" value={id} />
                    <input type="hidden" name="paid" value={me.paid_at ? "0" : "1"} />
                    <button className="btn-secondary w-full">{me.paid_at ? "Paid ✓ (undo)" : "I've paid"}</button>
                  </form>
                </>
              )}
              <form action={flagReceipt}>
                <input type="hidden" name="group_id" value={id} />
                <input type="hidden" name="flag" value={flagged ? "0" : "1"} />
                <button className="text-sm text-navy underline">
                  {flagged ? "Clear the flag" : "Something's wrong with this receipt"}
                </button>
              </form>
            </>
          ) : (
            <p className="text-sm text-muted">
              After the ride, {iAmBooker ? "you upload" : `${booker?.first_name ?? "the booker"} uploads`} the
              receipt and everyone sees their exact share.
            </p>
          )}
          {iAmBooker && !solo && <ReceiptUpload groupId={id} hasReceipt={Boolean(total)} />}
        </section>

        <div className="flex justify-between text-sm">
          {shareToken && <ShareButton token={shareToken as string} />}
          {!solo && <Link href={`/groups/${id}/report`} className="text-navy underline">Report or block</Link>}
        </div>
      </main>
      <BottomNav active="trips" />
    </>
  );
}
