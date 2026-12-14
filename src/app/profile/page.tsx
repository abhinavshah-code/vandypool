import { redirect } from "next/navigation";
import { createClient, getUserId } from "@/lib/supabase/server";
import { formatPhone } from "@/lib/constants";
import { BottomNav } from "@/components/bottom-nav";
import { ProfileForm } from "./profile-form";

export const metadata = { title: "Profile · VandyPool" };

export default async function ProfilePage() {
  const userId = await getUserId();
  if (!userId) redirect("/");
  const supabase = await createClient();
  const [{ data: profile }, { data: priv }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
    supabase.from("private_profiles").select("*").eq("id", userId).maybeSingle(),
  ]);
  const firstTime = !profile || !priv;

  return (
    <>
      <main className="flex flex-1 flex-col gap-6 px-6 py-8">
        <div>
          {firstTime && <p className="text-sm font-semibold uppercase text-muted">One-time setup</p>}
          <h1 className="text-2xl font-bold text-navy">
            {firstTime ? "Tell your ride-mates who you are" : "Your profile"}
          </h1>
        </div>
        <ProfileForm
          userId={userId}
          firstTime={firstTime}
          initial={{
            first_name: profile?.first_name ?? "",
            last_initial: profile?.last_initial ?? "",
            class_year: profile?.class_year ?? "",
            photo_path: profile?.photo_path ?? "",
            phone: priv?.phone ? formatPhone(priv.phone) : "",
            pay_method: priv?.pay_method ?? "venmo",
            pay_handle:
              priv?.pay_method === "zelle" && priv?.pay_handle?.startsWith("+1")
                ? formatPhone(priv.pay_handle)
                : (priv?.pay_handle ?? ""),
            gender: priv?.gender ?? "",
          }}
        />
        {!firstTime && (
          <form action="/auth/sign-out" method="post">
            <button className="btn-secondary w-full">Sign out</button>
          </form>
        )}
      </main>
      {!firstTime && <BottomNav active="profile" />}
    </>
  );
}
