import type { Metadata } from "next";
import { Liquidations } from "@/components/app/Liquidations";

export const metadata: Metadata = { title: "Liquidations · Dandelion" };

export default function LiquidationsPage() {
  return <Liquidations />;
}
