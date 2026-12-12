import Link from "next/link";

const links = [
  { href: "#limits", label: "Limits" },
  { href: "#roots", label: "Roots" },
  { href: "#safety", label: "Safety" },
  { href: "#roadmap", label: "Roadmap" },
];

export function Nav() {
  return (
    <header className="fixed inset-x-0 top-0 z-30 border-b border-hair/60 bg-night/55 backdrop-blur-xl">
      <nav className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-6 px-4 md:px-10">
        <Link href="/" className="font-display text-2xl font-medium">
          Dandelion
        </Link>
        <ul className="hidden items-center gap-8 text-sm text-mist md:flex">
          {links.map((l) => (
            <li key={l.href}>
              <a href={l.href} className="transition-colors hover:text-seed">
                {l.label}
              </a>
            </li>
          ))}
        </ul>
        <Link href="/app" className="btn btn-quiet btn-sm">
          Open app
        </Link>
      </nav>
    </header>
  );
}
