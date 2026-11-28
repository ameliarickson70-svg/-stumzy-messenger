import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "STUMZY MESSENGER",
  description: "A more meaningful way to connect.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
