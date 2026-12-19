import "./globals.css";
import type { ReactNode } from "react";
import { AppProvider } from "@/lib/app";
import { Shell } from "@/components/Shell";

export const metadata = { title: "SOFABI Jawelry — Intelligence Copilot", description: "Manufacturing intelligence for jewelry production — demo on fictional data" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("jic_theme");if(t==="light")document.documentElement.dataset.theme="light"}catch(e){}` }} /></head>
      <body>
        <AppProvider><Shell>{children}</Shell></AppProvider>
      </body>
    </html>
  );
}
