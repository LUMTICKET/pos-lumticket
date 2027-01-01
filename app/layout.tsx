import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lumticket Agent POS",
  description: "Sell and print Lumticket bus and event tickets at the counter.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
