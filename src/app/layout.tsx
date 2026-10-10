import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Uniroad",
  description: "Explore universities, compare programs, and build your shortlist.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
