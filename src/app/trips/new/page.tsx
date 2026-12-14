import { redirect } from "next/navigation";
import { createClient, getUserId } from "@/lib/supabase/server";
import { todayInNashville } from "@/lib/time";
import { BottomNav } from "@/components/bottom-nav";
import { TripForm } from "./trip-form";

export const metadata = { title: "Post a trip · VandyPool" };

export default async function NewTripPage({ searchParams }: PageProps<"/trips/new">) {
  const userId = await getUserId();
  if (!userId) redirect("/");
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("id").eq("id", userId).maybeSingle();
  if (!profile) redirect("/profile");

  const { direction } = await searchParams;
  return (
    <>
      <main className="flex flex-1 flex-col gap-6 px-6 py-8">
        <h1 className="text-2xl font-bold text-navy">Post a trip</h1>
        <TripForm
          initialDirection={direction === "from_bna" ? "from_bna" : "to_bna"}
          minDate={todayInNashville()}
        />
      </main>
      <BottomNav active="post" />
    </>
  );
}
