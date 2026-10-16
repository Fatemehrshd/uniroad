"use client";

import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ChatSource } from "@/lib/schemas/chat";

/**
 * The official pages an answer used, as links, under the answer — never as their text.
 *
 * This is phase 3's Q6 (links only) and the promise the whole project makes: `/api/chat` sends the
 * retrieved pages *before* the answer begins, so the reader can always see what the assistant looked
 * at, whether or not the answer turned out to be useful.
 *
 * The note beside them says the pages are in their original language, because they are: the corpus is
 * mostly English but includes Dutch and German pages, and a Persian reader is about to open one.
 */
export function AnswerSources({ sources }: { sources: ChatSource[] }) {
  const t = useTranslations("chat");

  if (sources.length === 0) return null;

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      <p className="text-caption font-semibold text-muted">{t("sources")}</p>
      <ul className="flex flex-col gap-1.5">
        {sources.map((source) => (
          <li key={source.sourceUrl}>
            <a
              href={source.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-start gap-1.5 text-label text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {/* A page title can be a long sentence from the university's own site; `bdi` keeps it
                  from reordering the line inside an RTL paragraph. */}
              <bdi className="break-words">{source.title}</bdi>
              <ExternalLink aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
            </a>
          </li>
        ))}
      </ul>
      <p className="text-caption text-muted">{t("sourcesNote")}</p>
    </div>
  );
}
