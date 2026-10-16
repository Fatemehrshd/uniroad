"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { ChatFeedbackRequest } from "@/lib/schemas/chat";
import { cn } from "@/lib/utils";

/**
 * The design's `Was this helpful?` row under an answer.
 *
 * The row writes **one anonymous** row through `/api/chat/feedback` and then says thank you. There is
 * no login and no user id, so what is recorded is the question, the rating and the first 300 characters
 * of the answer — never who asked (phase 3 §1).
 *
 * A failed write is not shown as an error: the reader's answer was still counted as far as they are
 * concerned, and turning a favour into an error message is the wrong trade. It is logged instead.
 */
export function FeedbackPrompt({
  universitySlug,
  locale,
  question,
  answerExcerpt,
}: {
  universitySlug: string;
  locale: "en" | "fa";
  question: string;
  answerExcerpt: string;
}) {
  const t = useTranslations("chat");
  const [state, setState] = useState<"asking" | "sending" | "done">("asking");

  const send = async (rating: ChatFeedbackRequest["rating"]) => {
    if (state !== "asking") return;
    setState("sending");

    try {
      await fetch("/api/chat/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          universitySlug,
          locale,
          rating,
          question,
          answerExcerpt: answerExcerpt.slice(0, 300),
        }),
      });
    } catch (error) {
      console.warn("[chat] feedback was not stored:", error);
    }

    setState("done");
  };

  if (state === "done") {
    return <p className="text-caption text-muted">{t("helpfulThanks")}</p>;
  }

  const button = "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-caption transition-colors";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-caption text-muted">{t("helpful")}</span>
      <button
        type="button"
        onClick={() => send("helpful")}
        disabled={state === "sending"}
        className={cn(button, "text-primary hover:bg-primary-soft disabled:opacity-60")}
      >
        <ThumbsUp aria-hidden="true" className="size-3.5" />
        {t("helpfulYes")}
      </button>
      <button
        type="button"
        onClick={() => send("not_helpful")}
        disabled={state === "sending"}
        className={cn(button, "text-muted hover:bg-surface-muted hover:text-ink disabled:opacity-60")}
      >
        <ThumbsDown aria-hidden="true" className="size-3.5" />
        {t("helpfulNo")}
      </button>
    </div>
  );
}
