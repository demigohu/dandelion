import Link from "next/link";

export function Footer() {
  return (
    <footer className="mx-auto max-w-[1400px] px-4 pb-10 pt-24 md:px-10 md:pt-32">
      <div className="flex flex-col items-start gap-8 md:flex-row md:items-end md:justify-between">
        <h2 className="max-w-2xl font-display text-5xl font-medium leading-[1.02] tracking-[-0.02em] text-balance md:text-7xl">
          Try it on testnet with free test tokens
        </h2>
        <Link href="/app" className="btn btn-primary">
          Open app
        </Link>
      </div>
      <div className="mt-20 flex flex-col gap-3 border-t border-hair pt-6 text-sm text-mist md:flex-row md:justify-between">
        <p>Dandelion runs on Meta Earth testnet. Test assets have no value.</p>
        <p>Identity from ME ID, on ME Hub</p>
      </div>
    </footer>
  );
}
