import type { Metadata } from "next";
import { MarketsPage } from "@/components/app/MarketsPage";

export const metadata: Metadata = { title: "Markets · Dandelion" };

export default function Markets() {
  return <MarketsPage />;
}
