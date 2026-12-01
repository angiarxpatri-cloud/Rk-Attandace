"use client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <main className="grid min-h-screen place-items-center px-6">
          <div className="max-w-md text-center">
            <h1 className="text-2xl font-semibold">RK Life Care is unavailable</h1>
            <p className="mt-2 text-sm text-slate-500">Refresh the page. Technical details are kept in the server log.</p>
            <button className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-sm text-white" onClick={() => reset()}>Reload</button>
          </div>
        </main>
      </body>
    </html>
  );
}
