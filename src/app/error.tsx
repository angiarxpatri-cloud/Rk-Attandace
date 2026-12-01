"use client";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="grid min-h-screen place-items-center px-6">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-semibold">This page could not be loaded</h1>
        <p className="mt-2 text-sm text-slate-500">The request failed. Try again. If it keeps failing, sign in once more.</p>
        <button className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-sm text-white" onClick={() => reset()}>Try again</button>
      </div>
    </main>
  );
}
