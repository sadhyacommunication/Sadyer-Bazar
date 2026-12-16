"use client";

import React, { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[GlobalError]", error);
  }, [error]);

  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F8FBF9] text-stone-900 flex items-center justify-center p-4 font-sans">
        <div className="max-w-md w-full bg-white rounded-3xl border border-stone-200 p-8 text-center shadow-sm space-y-4">
          <h1 className="text-xl font-extrabold text-stone-900">
            Sadhyer Bazar — Temporary Error
          </h1>
          <p className="text-sm text-stone-600">
            We encountered an unexpected error loading this page. Please reload
            to continue.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="px-5 py-2.5 rounded-xl bg-[#058E63] hover:bg-[#047852] text-white text-sm font-bold cursor-pointer"
          >
            Reload Page
          </button>
        </div>
      </body>
    </html>
  );
}
