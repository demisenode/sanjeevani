import type { Metadata, Viewport } from "next";
import { Fraunces, IBM_Plex_Mono, Mukta, Noto_Sans_Tamil } from "next/font/google";
import { Toaster } from "sonner";
import { MotionProvider } from "@/components/motion-provider";
import { APP_NAME, PROTOTYPE_NOTICE } from "@/lib/constants";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-fraunces",
  display: "swap",
});

const mukta = Mukta({
  subsets: ["latin", "devanagari"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mukta",
  display: "swap",
});

const notoTamil = Noto_Sans_Tamil({
  subsets: ["tamil"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-noto-tamil",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${APP_NAME} — Multilingual Bedside Care`,
  description: `Clear multilingual bedside medication instructions and nurse escalation. ${PROTOTYPE_NOTICE}.`,
  manifest: "/site.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#14533C" },
    { media: "(prefers-color-scheme: dark)", color: "#14533C" },
  ],
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${mukta.variable} ${notoTamil.variable} ${ibmPlexMono.variable}`}
    >
      <body className="antialiased">
        <MotionProvider>
          {children}
          <Toaster
            richColors
            closeButton
            position="top-center"
            theme="light"
            toastOptions={{
              className:
                "!rounded-[16px] !border !border-border !bg-surface !text-ink !shadow-[0_10px_28px_rgba(22,36,30,0.12)]",
            }}
          />
        </MotionProvider>
      </body>
    </html>
  );
}
