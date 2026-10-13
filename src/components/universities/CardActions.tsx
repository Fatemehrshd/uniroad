"use client";

import { Bookmark, Scale } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/**
 * Save and Compare are phase-4 features. The design shows them on every card, so in
 * phase 1 they are rendered exactly as designed but **inactive** — clicking one explains
 * that instead of doing nothing (and that is also where the Sonner toaster is exercised).
 */
export function CardActions({ className }: { className?: string }) {
  const t = useTranslations("Card");
  const tToast = useTranslations("Toasts");

  const explain = () => toast.info(tToast("phaseFour"));

  return (
    <div className={className}>
      <Button type="button" variant="ghost" size="sm" onClick={explain}>
        <Bookmark aria-hidden="true" className="size-3.5" />
        {t("save")}
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={explain}>
        <Scale aria-hidden="true" className="size-3.5" />
        {t("compare")}
      </Button>
    </div>
  );
}
