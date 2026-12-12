import type { Metadata } from "next";
import { ActionDialog } from "@/components/app/ActionDialog";
import { DataToggle } from "@/components/app/DataToggle";
import { Faucet } from "@/components/app/Faucet";
import { Header } from "@/components/app/Header";
import { IdentityCard } from "@/components/app/IdentityCard";
import { Liquidations } from "@/components/app/Liquidations";
import { Markets } from "@/components/app/Markets";
import { PositionSummary } from "@/components/app/PositionSummary";
import { Positions } from "@/components/app/Positions";
import { ProtocolStats } from "@/components/app/ProtocolStats";
import { AppProvider } from "@/components/app/state";
import { TxStatus } from "@/components/app/TxStatus";

export const metadata: Metadata = {
  title: "Dandelion app",
  description: "Supply, borrow and repay on Dandelion, with limits set by your ME ID.",
};

export default function AppPage() {
  return (
    <AppProvider>
      <Header />
      <main className="mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1fr)] gap-10 px-4 py-8 md:px-8 md:py-10">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-6">
            <PositionSummary />
            <Positions />
            <Faucet />
          </div>
          <aside className="grid content-start gap-6">
            <IdentityCard />
          </aside>
        </div>
        <Markets />
        <Liquidations />
        <ProtocolStats />
      </main>
      <ActionDialog />
      <TxStatus />
      <DataToggle />
    </AppProvider>
  );
}
