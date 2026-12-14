import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient, getUserId } from "@/lib/supabase/server";
import { reportOrBlock } from "../../actions";

export const metadata = { title: "Report or block · VandyPool" };

const REASONS = [
  ["no_show", "Didn't show up"],
  ["unsafe", "Made me feel unsafe"],
  ["harassment", "Harassment or rude behavior"],
  ["payment", "Didn't pay their share"],
  ["fake_profile", "Fake name or photo"],
  ["other", "Something else"],
] as const;

export default async function ReportPage({ params, searchParams }: PageProps<"/groups/[id]/report">) {
  const userId = await getUserId();
  if (!userId) redirect("/");
  const { id } = await params;
  const { error } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.rpc("group_details", { p_group: id });
  const others = ((data ?? []) as { user_id: string; first_name: string; last_initial: string }[]).filter(
    (m) => m.user_id !== userId,
  );
  if (!data?.length) notFound();

  return (
    <main className="flex flex-1 flex-col gap-5 px-6 py-8">
      <h1 className="text-2xl font-bold text-navy">Report or block</h1>
      <p className="text-sm text-muted">
        Reports are private. The VandyPool team reviews each one and removes people who break the
        rules. In an emergency, call 911.
      </p>
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      <form action={reportOrBlock} className="flex flex-col gap-4">
        <input type="hidden" name="group_id" value={id} />
        <div>
          <label htmlFor="user_id" className="field-label">Who?</label>
          <select id="user_id" name="user_id" className="field-input" required>
            {others.map((m) => (
              <option key={m.user_id} value={m.user_id}>{m.first_name} {m.last_initial}.</option>
            ))}
          </select>
        </div>
        <fieldset>
          <legend className="field-label">What happened? (leave blank to only block)</legend>
          <div className="flex flex-col gap-2">
            {REASONS.map(([v, label]) => (
              <label key={v} className="flex min-h-11 items-center gap-3 rounded-lg border border-line-strong bg-white px-3">
                <input type="radio" name="reason" value={v} className="accent-navy" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor="details" className="field-label">Details (optional)</label>
          <textarea id="details" name="details" rows={4} maxLength={2000} className="field-input py-2" />
        </div>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="block" className="mt-1 size-5 accent-navy" />
          <span>Block them. You&apos;ll never be matched with each other again.</span>
        </label>
        <button className="btn-primary">Send</button>
        <Link href={`/groups/${id}`} className="text-center text-sm text-navy underline">Cancel</Link>
      </form>
    </main>
  );
}
