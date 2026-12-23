import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "PlanPulse", template: "%s | PlanPulse" },
  description: "Subscription analytics for revenue operations teams.",
};

/** Runs before first paint so a dark-theme visitor never sees a white flash. */
const THEME = `try{var t=localStorage.getItem("theme")}catch(e){}document.documentElement.dataset.theme=t||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME }} /></head>
      <body>{children}</body>
    </html>
  );
}
