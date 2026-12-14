import Link from "next/link";
import { LiveStatus } from "./LiveStatus";

const pages = [
  { href: "#how", label: "How it works" },
  { href: "#limits", label: "Limits" },
  { href: "#liquidation", label: "Safety" },
  { href: "#pools", label: "Pools" },
];

/** Forest-deep close: big serif links, bracket labels, the wordmark filled with the line-art pattern (§5.10). */
export function Footer() {
  return (
    <footer className="px-3 pb-3">
      <div className="rounded-2xl bg-forest-deep px-6 pb-8 pt-16 text-seed md:px-12 md:pt-24">
        <div className="grid gap-12 md:grid-cols-3">
          <nav aria-label="Pages">
            <p className="label text-seed/60">( Pages )</p>
            <ul className="mt-6 grid gap-1">
              {pages.map((p) => (
                <li key={p.href}>
                  <a href={p.href} className="font-display text-4xl transition-colors hover:text-pollen md:text-5xl">
                    {p.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div>
            <p className="label text-seed/60">( App )</p>
            <ul className="mt-6 grid gap-2 text-lg">
              <li>
                <Link href="/app" className="underline decoration-1 underline-offset-4 hover:text-pollen">
                  Open app
                </Link>
              </li>
              <li className="text-seed/75">Supply, borrow and repay with your ME ID</li>
              <li className="text-seed/75">Free test tokens every 24 hours</li>
            </ul>
          </div>
          <div>
            <p className="label text-seed/60">( Network )</p>
            <div className="mt-6 grid gap-3">
              <LiveStatus />
              <p className="text-seed/75">Dandelion runs on Meta Earth testnet. Test assets have no value.</p>
            </div>
          </div>
        </div>
        <p
          aria-hidden="true"
          className="mt-20 select-none bg-[url(/art/pattern-forest.webp)] bg-[length:520px] bg-repeat-x bg-paper bg-clip-text text-center font-display text-[11.5vw] md:text-[min(14vw,15rem)] font-bold uppercase leading-[0.85] tracking-[-0.03em] text-transparent"
        >
          Dandelion
        </p>
        <p className="mt-8 text-center text-sm text-seed/60">Identity from ME ID, on ME Hub</p>
      </div>
    </footer>
  );
}
