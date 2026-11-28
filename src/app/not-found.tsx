import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center px-6 text-center">
      <div>
        <p className="text-sm font-semibold text-blue-600">404</p>
        <h1 className="mt-2 text-3xl font-semibold">That page is not in RK Life Care.</h1>
        <Link href="/" className="mt-4 inline-block text-sm text-blue-600">Return to the entrance</Link>
      </div>
    </main>
  );
}
