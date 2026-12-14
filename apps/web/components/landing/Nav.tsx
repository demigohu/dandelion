import Link from "next/link";

const left = [
  { href: "#how", label: "How it works" },
  { href: "#limits", label: "Limits" },
  { href: "#liquidation", label: "Safety" },
];
const right = [
  { href: "#pools", label: "Pools" },
  { href: "#roadmap", label: "Roadmap" },
];

const link = "label transition-colors hover:text-forest";

/** Split nav around the centred wordmark (§5). */
export function Nav() {
  return (
    <header className="fixed inset-x-0 top-0 z-30 border-b border-hair bg-paper/90 backdrop-blur-md">
      <nav className="mx-auto grid h-16 max-w-[1440px] grid-cols-[1fr_auto_1fr] items-center gap-6 px-4 md:px-12">
        <ul className="hidden gap-10 md:flex">
          {left.map((l) => (
            <li key={l.href}>
              <a href={l.href} className={link}>
                {l.label}
              </a>
            </li>
          ))}
        </ul>
        <Link href="/" className="col-start-1 font-display text-3xl font-normal uppercase tracking-[0.08em] md:col-start-2">
          Dandelion
        </Link>
        <ul className="flex items-center justify-end gap-10">
          {right.map((l) => (
            <li key={l.href} className="hidden md:block">
              <a href={l.href} className={link}>
                {l.label}
              </a>
            </li>
          ))}
          <li>
            <Link href="/app" className={`${link} underline decoration-1 underline-offset-4`}>
              Open app
            </Link>
          </li>
        </ul>
      </nav>
    </header>
  );
}
