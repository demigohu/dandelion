import type { Metadata } from "next";
import { Hanken_Grotesk, IBM_Plex_Mono, Playfair_Display } from "next/font/google";
import "./globals.css";

const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  weight: ["400", "700"],
  style: ["normal", "italic"],
});

const hanken = Hanken_Grotesk({
  variable: "--font-hanken",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "Dandelion",
  description: "Lend and borrow on ME Hub. Your ME ID's KYC level and repayment record set how much of your collateral you can borrow against.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the inline script below may add the `seen` class before React hydrates.
    <html lang="en" className={`${playfair.variable} ${hanken.variable} ${plexMono.variable} antialiased`} suppressHydrationWarning>
      <head>
        {/* The preloader plays once per tab: on a repeat load, or once it has lifted, `seen` skips it. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var d=document.documentElement;if(sessionStorage.getItem("dl-seen"))d.classList.add("seen");sessionStorage.setItem("dl-seen","1");setTimeout(function(){d.classList.add("seen")},1700)}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
