import Link from "next/link";

const ITEMS = [
  { key: "trips", href: "/home", label: "Trips" },
  { key: "post", href: "/trips/new", label: "Post" },
  { key: "profile", href: "/profile", label: "Profile" },
] as const;

export function BottomNav({ active }: { active: (typeof ITEMS)[number]["key"] }) {
  return (
    <nav className="sticky bottom-0 grid grid-cols-3 border-t border-line bg-white" aria-label="Main">
      {ITEMS.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          aria-current={active === item.key ? "page" : undefined}
          className={`flex min-h-14 items-center justify-center text-sm font-semibold ${
            active === item.key ? "text-navy" : "text-muted"
          }`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
