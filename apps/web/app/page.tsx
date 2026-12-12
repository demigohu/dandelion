import { Footer } from "@/components/landing/Footer";
import { Hero } from "@/components/landing/Hero";
import { Limits } from "@/components/landing/Limits";
import { LiveMarkets } from "@/components/landing/LiveMarkets";
import { Nav } from "@/components/landing/Nav";
import { Problem } from "@/components/landing/Problem";
import { Roadmap } from "@/components/landing/Roadmap";
import { Roots } from "@/components/landing/Roots";
import { Safety } from "@/components/landing/Safety";

export default function Home() {
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <Problem />
        <Limits />
        <Roots />
        <Safety />
        <LiveMarkets />
        <Roadmap />
      </main>
      <Footer />
    </>
  );
}
