import { Reveal } from "../Reveal";

const phases = [
  { name: "Testnet", now: true, body: "Everything on this page, live on mechain_400-1 with test assets" },
  { name: "Mainnet", body: "Real MEC and a real stablecoin, after an external audit and a MEC market price" },
  {
    name: "Liquidity hub over MBC",
    body: "Assets from ME RollApps and Cosmos chains arrive over MBC. Lenders anywhere supply with no ME ID.",
  },
  { name: "Backstop and receipts", body: "Staked deposits as first loss for bad debt, and deposit tokens other ME apps can use" },
  { name: "Credit across ME", body: "RollApps read a borrower's Roots over MBC, which already carries cross-chain DID" },
];

export function Roadmap() {
  return (
    <section id="roadmap" className="scroll-mt-16 bg-night-2 py-24 md:py-32">
      <Reveal className="mx-auto max-w-[1400px] px-4 md:px-10">
        <h2 className="max-w-3xl font-display text-4xl font-medium leading-[1.05] tracking-[-0.02em] text-balance md:text-6xl">
          Assets travel to ME Hub. Identity stays where it lives
        </h2>
        <p className="mt-6 max-w-[56ch] leading-relaxed text-mist md:text-lg">
          Borrowing needs the ME ID in the same transaction, so the lending engine stays on ME Hub and liquidity comes to it.
        </p>
      </Reveal>
      <ol className="mx-auto mt-14 flex max-w-[1400px] snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-4 md:scroll-px-10 md:px-10">
        {phases.map((p) => (
          <li
            key={p.name}
            className={`flex w-[78vw] max-w-80 shrink-0 snap-start flex-col gap-4 rounded-2xl border p-6 ${p.now ? "border-seed/25 bg-meadow" : "border-hair"}`}
          >
            <h3 className="font-display text-2xl font-medium">{p.name}</h3>
            <p className="text-sm leading-relaxed text-mist">{p.body}</p>
            {p.now && <p className="mt-auto text-sm text-pollen">Live now</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
