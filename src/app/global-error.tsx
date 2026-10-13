"use client";

import { ErrorState } from "@/components/states/ErrorState";
import "../app/globals.css";

/**
 * Last-resort boundary: it replaces the root layout, so the locale, the next-intl
 * provider and its catalogue are all unavailable here. That is why this one screen
 * carries both languages inline instead of translating — it must also survive an
 * error thrown *by* the provider itself.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" dir="ltr">
      <body className="min-h-screen antialiased">
        <ErrorState
          code={error.digest ? `Error ${error.digest}` : undefined}
          title="Something went wrong."
          description="The page could not be loaded. Please try again. / صفحه بارگذاری نشد؛ لطفاً دوباره تلاش کنید."
          actions={
            <button
              type="button"
              onClick={reset}
              className="h-12 rounded-md bg-primary px-5 text-body font-semibold text-white"
            >
              Try again · تلاش دوباره
            </button>
          }
        />
      </body>
    </html>
  );
}
