const PATHS = {
  overview: "M4 19V11M10 19V5M16 19v-6M21 19H3",
  customers: "M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M10 10.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5M20.5 19v-1.5a3.5 3.5 0 0 0-2.6-3.4M15 4.2a3.25 3.25 0 0 1 0 6.1",
  plans: "m12 3.5 8.5 4.5L12 12.5 3.5 8 12 3.5M3.5 12l8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5",
  invoices: "M6 3.5h12v17l-3-2-3 2-3-2-3 2v-17M9.5 8.5h5M9.5 12.5h5",
  billing: "M3 12h4l2.5-7 5 14 2.5-7h4",
  team: "M12 3.5 19.5 6v5.5c0 4.5-3 7.5-7.5 9-4.5-1.5-7.5-4.5-7.5-9V6L12 3.5M9 12l2.2 2.2L15.2 10",
  audit: "M8.5 6.5H20M8.5 12H20M8.5 17.5H20M4 6.5h.01M4 12h.01M4 17.5h.01",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
  moon: "M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5",
  signout: "M9.5 20H5.5a1.5 1.5 0 0 1-1.5-1.5v-13A1.5 1.5 0 0 1 5.5 4h4M15.5 16l4-4-4-4M19.5 12h-10",
  check: "m5 12.5 4.5 4.5L19 7.5",
} as const;
export type IconName = keyof typeof PATHS;
export const Icon = ({ name }: { name: IconName }) => (
  <svg viewBox="0 0 24 24" className="size-4.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[name]} /></svg>
);
export const Logo = ({ className = "size-7" }: { className?: string }) => (
  <svg viewBox="0 0 32 32" className={className} aria-hidden><rect width="32" height="32" rx="7" fill="#1b64be" /><path d="M6 18h5l3-9 5 14 3-9h4" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
