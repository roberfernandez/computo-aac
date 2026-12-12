import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Còmput AAC",
  description: "Calculadora del calendari laboral AAC: còmput diari, setmanal, mensual i anual.",
  applicationName: "Còmput AAC",
  manifest: "/computo-aac/manifest.webmanifest",
  icons: {
    icon: [{ url: "/computo-aac/computo-aac-v3-192.png", sizes: "192x192", type: "image/png" }],
    shortcut: "/computo-aac/computo-aac-v3-192.png",
    apple: [{ url: "/computo-aac/computo-aac-v3-192.png", sizes: "192x192", type: "image/png" }],
  },
};

export default function RootLayout({children}:{children:React.ReactNode}){
  return <html lang="ca"><body>{children}</body></html>;
}

