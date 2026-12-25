import type { Metadata } from "next";
import { APP_NAME, PROTOTYPE_NOTICE } from "@/lib/constants";
import "./globals.css";

export const metadata: Metadata = {
  title: `${APP_NAME} — Multilingual Bedside Care`,
  description: `Clear multilingual bedside medication instructions and nurse escalation. ${PROTOTYPE_NOTICE}.`,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
