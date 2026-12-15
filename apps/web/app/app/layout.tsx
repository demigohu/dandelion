import type { Metadata } from "next";
import { ActionDialog } from "@/components/app/ActionDialog";
import { DataToggle } from "@/components/app/DataToggle";
import { AppProvider } from "@/components/app/state";
import { TopBar } from "@/components/app/TopBar";
import { TxStatus } from "@/components/app/TxStatus";

export const metadata: Metadata = {
  title: "Dandelion app",
  description: "Supply, borrow and repay on Dandelion. Your ME ID sets how much of your collateral you can borrow against.",
};

export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <AppProvider>
      <TopBar />
      <main className="pb-24">{children}</main>
      <ActionDialog />
      <TxStatus />
      <DataToggle />
    </AppProvider>
  );
}
