import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import "./globals.css";

const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin", "cyrillic"],
  weight: ["600", "700", "800", "900"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")),
  title: "Oki Fluent Twin",
  description: "Запиши 15 секунд на английском и услышь свой голос с более чётким произношением.",
  openGraph: {
    title: "Oki Fluent Twin — Hear yourself fluent.",
    description: "Запиши 15 секунд на английском и услышь своего двойника без акцента.",
    images: ["/img/tile-twin.webp"],
  },
};

export const viewport: Viewport = {
  themeColor: "#1a9ff0",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" className={`${nunito.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
