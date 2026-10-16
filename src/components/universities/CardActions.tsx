"use client";

import { Bookmark, Scale } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  addToCompare,
  canAddToCompare,
  isComparing,
  isSaved,
  removeFromCompare,
  toggleSaved,
} from "@/lib/lists";
import { useLists } from "@/lib/use-lists";
import { cn } from "@/lib/utils";

/**
 * `Save` and `Compare` — real since phase 4. The lists live in the reader's browser
 * ([`lists.ts`](../../lib/lists.ts)), so there is nothing to await and nothing that can fail
 * server-side; the button reflects the store and writes to it.
 *
 * `variant: "hero"` is the university page's own wording (`Add to compare`), where the card's short
 * `Compare` would be ambiguous. Both variants share one store, so a university saved from the results
 * page shows as saved on its own page.
 *
 * Until the store has been read, the buttons show their resting labels: the stored lists are not
 * known to the server, so rendering a saved state before the read would be a hydration mismatch.
 */
export function CardActions({
  slug,
  className,
  variant = "card",
}: {
  slug: string;
  className?: string;
  variant?: "card" | "hero";
}) {
  const t = useTranslations("Card");
  const tUniversity = useTranslations("University");
  const { lists, ready, update } = useLists();

  const saved = ready && isSaved(lists, slug);
  const comparing = ready && isComparing(lists, slug);
  const hero = variant === "hero";

  function onSave() {
    update(toggleSaved(lists, slug, new Date().toISOString()));
    toast(saved ? t("unsaveToast") : t("saveToast"));
  }

  function onCompare() {
    if (comparing) {
      update(removeFromCompare(lists, slug));
      toast(t("uncompareToast"));
      return;
    }

    // The fourth is **refused**, not swapped: dropping a university the reader chose, without telling
    // them, is the kind of quiet wrong answer this project keeps refusing elsewhere.
    if (!canAddToCompare(lists, slug)) {
      toast.error(t("compareFull"));
      return;
    }

    update(addToCompare(lists, slug));
    toast(t("compareToast"));
  }

  return (
    <div className={className}>
      <Button
        type="button"
        variant={hero ? "outline" : "ghost"}
        size="sm"
        onClick={onSave}
        aria-pressed={saved}
      >
        <Bookmark aria-hidden="true" className={cn("size-3.5", saved && "fill-current")} />
        {saved ? t("saved") : t("save")}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onCompare}
        aria-pressed={comparing}
      >
        <Scale aria-hidden="true" className="size-3.5" />
        {comparing ? t("added") : hero ? tUniversity("addToCompare") : t("compare")}
      </Button>
    </div>
  );
}
