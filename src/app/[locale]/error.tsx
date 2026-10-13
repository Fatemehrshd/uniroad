"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { ErrorState } from "@/components/states/ErrorState";
import { RetryButton } from "@/components/states/RetryButton";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";

/**
 * Page-level error boundary. Users read a calm bilingual sentence with a retry
 * action; the technical message only goes to the console.
 */
export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("Errors");

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <ErrorState
      code={error.digest ? `Error ${error.digest}` : undefined}
      title={t("unexpected.title")}
      description={t("unexpected.body")}
      actions={
        <>
          <RetryButton onRetry={reset} />
          <Link href="/" className={buttonVariants({ variant: "outline", size: "lg" })}>
            {t("goHome")}
          </Link>
        </>
      }
    />
  );
}
