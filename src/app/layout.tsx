import type { Metadata } from "next";
import { Be_Vietnam_Pro, Lexend } from "next/font/google";
import { webCopy } from "@/copy/web";
import "./globals.css";

const lexend = Lexend({
  variable: "--font-lexend",
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600", "700"],
});

const beVietnam = Be_Vietnam_Pro({
  variable: "--font-bvp",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: webCopy.appName,
  description: webCopy.tagline,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`${lexend.variable} ${beVietnam.variable}`}>
      <body>{children}</body>
    </html>
  );
}
