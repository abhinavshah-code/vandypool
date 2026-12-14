import Link from "next/link";
import { SignInForm } from "./sign-in-form";

export default function SignInPage() {
  return (
    <main className="flex flex-1 flex-col justify-center gap-8 px-6 py-12">
      <div>
        <h1 className="text-4xl font-bold text-navy">VandyPool</h1>
        <p className="mt-3 text-lg text-muted">
          Split your Uber or Lyft to and from BNA with other Vandy students. Fewer cars, cheaper
          rides.
        </p>
      </div>
      <SignInForm />
      <p className="text-center text-sm text-muted">
        Student-run. Not affiliated with Uber, Lyft or Vanderbilt University.{" "}
        <Link href="/policy" className="underline">
          Rider policy
        </Link>
      </p>
    </main>
  );
}
