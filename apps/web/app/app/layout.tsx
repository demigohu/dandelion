import type { Metadata } from "next";
import { ActionDialog } from "@/components/app/ActionDialog";
import { DataToggle } from "@/components/app/DataToggle";
import { AppProvider } from "@/components/app/state";
import { TopBar } from "@/components/app/TopBar";
import { TxStatus } from "@/components/app/TxStatus";

export const metadata: Metadata = {
  title: "Dandelion app",
  description: "Supply, borrow and repay on Dandelion, with limits set by your ME ID.",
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
