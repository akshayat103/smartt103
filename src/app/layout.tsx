import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TroopHub – Scouting Troop Management Platform",
  description:
    "Manage troop inventory, outings, equipment borrowing, wishlists, donations, Google Drive knowledge, AI assistant, and WhatsApp communications.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}
