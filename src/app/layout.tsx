import type { Metadata } from "next";
import { Lexend } from "next/font/google";
import "./globals.css";

// next/font héberge la police avec l'appli : aucun appel à Google côté élève.
const lexend = Lexend({
  variable: "--font-lexend",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { template: "%s · PomaChess", default: "PomaChess" },
  applicationName: "PomaChess",
  description: "Jouer aux échecs entre copains de l'école.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={lexend.variable}>
      <body>{children}</body>
    </html>
  );
}
