import Link from "next/link";
export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-6 py-24">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-ink-2">The address may be mistyped, or the record was removed.</p>
      <Link href="/" className="btn mt-6">Back to PlanPulse</Link>
    </main>
  );
}
