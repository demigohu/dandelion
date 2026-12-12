import Link from "next/link";

export function Footer() {
  return (
    <footer className="mx-auto max-w-[1400px] px-4 pb-10 pt-24 md:px-10 md:pt-36">
      <div className="flex flex-col items-start gap-8 md:flex-row md:items-end md:justify-between">
        <h2 className="max-w-2xl font-display text-5xl font-medium leading-[1.02] text-balance md:text-7xl">
          Try the whole journey on testnet.
        </h2>
        <Link
          href="/app"
          className="rounded-full bg-pollen px-7 py-3.5 text-sm font-semibold text-night transition-transform hover:-translate-y-px active:scale-[0.98]"
        >
          Open app
        </Link>
      </div>
      <div className="mt-20 flex flex-col gap-3 border-t border-hair pt-6 text-sm text-mist md:flex-row md:justify-between">
        <p>Dandelion runs on Meta Earth testnet. Test assets have no value.</p>
        <p>Identity by ME ID. Built on ME Hub.</p>
      </div>
    </footer>
  );
}
