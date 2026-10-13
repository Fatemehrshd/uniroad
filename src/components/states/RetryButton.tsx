"use client";

import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** Re-runs the failed render. Only usable from a client error boundary's `reset`. */
export function RetryButton({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("Errors");

  return (
    <Button type="button" onClick={onRetry}>
      <RotateCcw aria-hidden="true" className="size-4" />
      {t("retry")}
    </Button>
  );
}
