import { Footer } from "@/components/landing/Footer";
import { Hero } from "@/components/landing/Hero";
import { Limits } from "@/components/landing/Limits";
import { Liquidation } from "@/components/landing/Liquidation";
import { Nav } from "@/components/landing/Nav";
import { Paths } from "@/components/landing/Paths";
import { PinnedCta } from "@/components/landing/PinnedCta";
import { Pools } from "@/components/landing/Pools";
import { Preloader } from "@/components/landing/Preloader";
import { Roadmap } from "@/components/landing/Roadmap";
import { Roots } from "@/components/landing/Roots";
import { Statement } from "@/components/landing/Statement";
import { Steps } from "@/components/landing/Steps";
import { Tiers } from "@/components/landing/Tiers";

export default function Home() {
  return (
    <>
      <Preloader />
      <Nav />
      <main>
        <Hero />
        <Statement />
        <Paths />
        <Steps />
        <Limits />
        <Tiers />
        <Roots />
        <Liquidation />
        <Pools />
        <Roadmap />
      </main>
      <Footer />
      <PinnedCta />
    </>
  );
}
