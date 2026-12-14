import Link from "next/link";

export const metadata = { title: "Rider policy · VandyPool" };

export default function PolicyPage() {
  return (
    <main className="flex flex-col gap-4 px-6 py-10 leading-relaxed">
      <h1 className="text-2xl font-bold text-navy">Rider responsibility policy</h1>
      <p>
        VandyPool only helps Vanderbilt students find each other to share a ride. It does not
        provide, book or control the ride, and riders share rides at their own risk.
      </p>
      <h2 className="text-lg font-semibold">VandyPool is not responsible for</h2>
      <ul className="list-disc pl-6">
        <li>The ride itself, which is between the riders and Uber or Lyft</li>
        <li>Arguments, fights or anything else that happens between riders</li>
        <li>Lost or damaged belongings</li>
        <li>Missed flights</li>
        <li>Money riders owe each other</li>
      </ul>
      <h2 className="text-lg font-semibold">What VandyPool does</h2>
      <p>
        Anyone can report or block another rider, and people who break the community rules are
        removed.
      </p>
      <h2 className="text-lg font-semibold">Community rules</h2>
      <ul className="list-disc pl-6">
        <li>Be on time. If your plans change, leave the group as early as you can.</li>
        <li>Pay the booker your share promptly.</li>
        <li>Be respectful in chat and in the car.</li>
        <li>Use your real name and photo.</li>
      </ul>
      <h2 className="text-lg font-semibold">Emergencies</h2>
      <p>
        VandyPool is not an emergency service. Call 911 or Vanderbilt University Public Safety. Uber&apos;s and Lyft&apos;s in-ride safety tools still apply during the ride.
      </p>
      <Link href="/" className="text-navy underline">
        Back
      </Link>
    </main>
  );
}
