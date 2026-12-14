import { notFound, redirect } from "next/navigation";
import { createClient, getUserId } from "@/lib/supabase/server";
import { FiltersForm } from "./filters-form";

export const metadata = { title: "Ride preferences · VandyPool" };

export default async function FiltersPage({ params }: PageProps<"/trips/[id]/filters">) {
  const userId = await getUserId();
  if (!userId) redirect("/");
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: trip }, { data: priv }] = await Promise.all([
    supabase.from("trips").select("id, filter_gender, filter_years").eq("id", id).maybeSingle(),
    supabase.from("private_profiles").select("gender").eq("id", userId).maybeSingle(),
  ]);
  if (!trip) notFound();

  return (
    <main className="flex flex-1 flex-col gap-5 px-6 py-8">
      <div>
        <h1 className="text-2xl font-bold text-navy">Who you&apos;d ride with</h1>
        <p className="mt-1 text-muted">All optional. Fewer filters means more matches and cheaper rides.</p>
      </div>
      <FiltersForm
        tripId={trip.id}
        initialGender={trip.filter_gender}
        initialYears={trip.filter_years}
        myGender={priv?.gender ?? ""}
      />
    </main>
  );
}
