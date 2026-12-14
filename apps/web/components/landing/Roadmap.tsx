import { Reveal, Rise } from "./motion";

const phases = [
  { name: "Testnet", now: true, body: "Everything on this page, live on mechain_400-1 with test assets" },
  { name: "Mainnet", body: "Real MEC and a real stablecoin, after an external audit and a MEC market price" },
  { name: "Liquidity hub over MBC", body: "Assets from ME RollApps and Cosmos chains arrive over MBC. Lenders anywhere supply with no ME ID." },
  { name: "Backstop and receipts", body: "Staked deposits as first loss for bad debt, and deposit tokens other ME apps can use" },
  { name: "Credit across ME", body: "RollApps read a borrower's Roots over MBC, which already carries cross-chain DID" },
];

/** A row of engraved cards (§5.9). */
export function Roadmap() {
  return (
    <section id="roadmap" className="scroll-mt-16 pb-28 md:pb-40">
      <div className="mx-auto max-w-[1440px] px-4 md:px-12">
        <h2 className="max-w-4xl font-display text-[clamp(2.5rem,5.5vw,4.5rem)] font-normal leading-[1.02] tracking-[-0.03em]">
          <Rise text="Assets travel to ME Hub." italic="Identity stays where it lives" />
        </h2>
        <Reveal delay={0.15}>
          <p className="mt-6 max-w-[56ch] text-lg leading-relaxed text-ink-2">
            Borrowing needs the ME ID in the same transaction, so the lending engine stays on ME Hub and liquidity comes to it.
          </p>
        </Reveal>
      </div>
      <ol className="mx-auto mt-14 flex max-w-[1440px] snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-6 md:scroll-px-12 md:px-12">
        {phases.map((p, i) => (
          <li key={p.name} className="engraved flex w-[78vw] max-w-80 shrink-0 snap-start flex-col gap-4 p-8">
            <p className="text-right font-display text-sm italic text-ink-3">No {String(i + 1).padStart(2, "0")}</p>
            <h3 className="font-display text-2xl">{p.name}</h3>
            <p className="text-sm leading-relaxed text-ink-2">{p.body}</p>
            {p.now && <p className="label mt-auto text-forest">Live now</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
