"use client";

import { ExternalLink, Loader2, Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AnswerSources } from "@/components/chat/AnswerSources";
import { FeedbackPrompt } from "@/components/chat/FeedbackPrompt";
import { ErrorState } from "@/components/states/ErrorState";
import { RetryButton } from "@/components/states/RetryButton";
import { Button } from "@/components/ui/button";
import { parsePart } from "@/lib/chat/stream";
import type { ErrorCode } from "@/lib/schemas";
import {
  CHAT_MAX_MESSAGES,
  CHAT_MAX_MESSAGE_CHARS,
  type ChatMessage,
  type ChatSource,
} from "@/lib/schemas/chat";
import { cn } from "@/lib/utils";

/**
 * The Ask AI panel: the design's placeholder, made real.
 *
 * It keeps the design's furniture — `Ask Uniroad AI`, `About <name>`, the disclaimer, the two
 * "try asking" suggestions, the `YOU` / `UNIROAD AI` labels, `Was this helpful?` — and adds the
 * conversation, the answer streaming in, the source links under each answer, and the honest
 * no-information state.
 *
 * Two rules from the phase are visible here rather than only in the API:
 *
 * - **Every answer keeps its own sources.** They arrive as the *first* part of the stream (`stream.ts`)
 *   and are stored on the turn, so scrolling back through a conversation still shows which official
 *   pages each answer came from.
 * - **A refusal is not an error.** When the assistant does not know, the answer is a normal answer
 *   (the catalogue's sentence) with the university's own website below it — no red, no retry, because
 *   "I don't know" is the correct outcome, not a failure.
 *
 * The conversation is not stored anywhere: the browser holds it, and each request carries the last
 * twelve messages. That is the phase's "nothing about the user is stored".
 */

type Turn = {
  role: "user" | "assistant";
  content: string;
  sources: ChatSource[];
  status: "streaming" | "done" | "error";
  errorCode?: ErrorCode;
  /** The question an answer belongs to, for the feedback row and for a retry. */
  question: string;
};

export function AskAiPanel({
  universityName,
  universitySlug,
  websiteUrl,
  variant = "inline",
}: {
  universityName: string;
  universitySlug: string;
  websiteUrl: string;
  /**
   * `inline` is the panel inside the page (the Ask AI tab): a bordered card that sizes itself.
   * `widget` is the same conversation inside the floating chat shell, which owns the frame, the title
   * and the height — so the panel drops its own card and header and lets the message list fill the
   * space instead of capping it.
   */
  variant?: "inline" | "widget";
}) {
  const t = useTranslations("chat");
  const tAskAi = useTranslations("University.askAi");
  const tErrors = useTranslations("Errors");
  const locale = useLocale() as "en" | "fa";

  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement | null>(null);

  // A new answer should be visible as it arrives — but only while the reader is at the bottom, so
  // someone who has scrolled up to re-read an earlier answer keeps their place. `busy` is what keeps a
  // request from outliving the panel: the in-flight fetch is aborted when this unmounts.
  const stickToBottom = useRef(true);
  useEffect(() => {
    const box = scroller.current;
    if (box && stickToBottom.current) box.scrollTo({ top: box.scrollHeight });
  }, [turns]);
  useEffect(() => () => inFlight.current?.abort(), []);

  const ask = async (raw: string, replaceFrom?: number) => {
    const question = raw.trim().slice(0, CHAT_MAX_MESSAGE_CHARS);
    if (question === "" || busy) return;

    // A retry replaces the failed exchange instead of appending a second copy of the question: the
    // failure and its question are dropped, and the question is asked again in their place. Appending
    // would leave the visible conversation with the same question twice and send the model two
    // consecutive user turns.
    const base = replaceFrom === undefined ? turns : turns.slice(0, replaceFrom);

    const asked: Turn = {
      role: "user",
      content: question,
      sources: [],
      status: "done",
      question,
    };

    // The history the request carries: this conversation, minus anything that failed, ending with the
    // question being asked. The contract caps it at twelve and at 1,000 characters **per message** —
    // and an answer from the model is capped at ~400 tokens, which is more than 1,000 characters, so
    // without the per-message slice one long answer makes every later question in that conversation
    // fail validation (`400 VALIDATION_ERROR`) with nothing on screen to explain it.
    const history: ChatMessage[] = [...base, asked]
      .filter((turn) => turn.status !== "error" && turn.content.trim() !== "")
      .map((turn) => ({ role: turn.role, content: turn.content.slice(0, CHAT_MAX_MESSAGE_CHARS) }))
      .slice(-CHAT_MAX_MESSAGES);

    setTurns([
      ...base,
      asked,
      { role: "assistant", content: "", sources: [], status: "streaming", question },
    ]);
    setInput("");
    setBusy(true);

    const patchAnswer = (patch: (turn: Turn) => Turn) =>
      setTurns((previous) =>
        previous.map((turn, index) => (index === previous.length - 1 ? patch(turn) : turn)),
      );

    const controller = new AbortController();
    inFlight.current = controller;

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ universitySlug, locale, messages: history }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        // A failure before the stream starts is plain JSON in the shared shape (contract §1.1).
        const failure = (await response.json().catch(() => null)) as { code?: ErrorCode } | null;
        const code = failure?.code ?? "INTERNAL_ERROR";
        patchAnswer((turn) => ({ ...turn, status: "error", errorCode: code }));
        toast.error(tErrors(`code.${code}`));
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const handle = (part: ReturnType<typeof parsePart>) => {
        if (!part) return;
        if (part.type === "sources") {
          patchAnswer((turn) => ({ ...turn, sources: part.sources }));
        } else if (part.type === "delta") {
          patchAnswer((turn) => ({ ...turn, content: turn.content + part.text }));
        } else if (part.type === "done") {
          patchAnswer((turn) => ({ ...turn, status: "done" }));
        } else {
          // The status line is long gone, so the failure travels inside the stream; the contract asks
          // for the toast, and the turn also offers a retry.
          patchAnswer((turn) => ({ ...turn, status: "error", errorCode: part.code }));
          toast.error(tErrors(`code.${part.code}`));
        }
      };

      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let newline = buffer.indexOf("\n");
        while (newline !== -1) {
          handle(parsePart(buffer.slice(0, newline)));
          buffer = buffer.slice(newline + 1);
          newline = buffer.indexOf("\n");
        }
      }
      handle(parsePart(buffer));
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error("[chat] request failed:", error);
      patchAnswer((turn) => ({ ...turn, status: "error", errorCode: "UPSTREAM_ERROR" }));
      toast.error(tErrors("code.UPSTREAM_ERROR"));
    } finally {
      inFlight.current = null;
      setBusy(false);
    }
  };

  const suggestions = [tAskAi("questionDocuments"), tAskAi("questionDeadline")];

  const widget = variant === "widget";

  return (
    <section
      className={
        widget
          ? "flex h-full min-h-0 flex-col gap-3 p-4"
          : "flex flex-col gap-4 rounded-xl border border-border bg-surface p-5 sm:p-6"
      }
    >
      {/* The widget's own header carries the title *and* the subtitle, so the panel prints neither —
          otherwise "About Delft University of Technology" appeared twice in the same panel. */}
      {!widget && (
        <div className="flex flex-col gap-1">
          <h2 className="text-panel text-ink lg:text-panel-lg">{tAskAi("title")}</h2>
          <p className="text-label text-muted">{tAskAi("about", { name: universityName })}</p>
        </div>
      )}

      {/* The disclaimer stays visible for the whole conversation, not only before the first question:
          it is the sentence that tells a reader to check the sources, and the moment it matters most is
          the moment there is an answer to check. */}
      <p className="rounded-lg bg-surface-muted p-3 text-caption text-muted">{tAskAi("disclaimer")}</p>

      {turns.length > 0 && (
        <div
          ref={scroller}
          className={cn(
            "flex flex-col gap-5 overflow-y-auto pe-1",
            // In the widget the conversation is whatever height is left over; inline it is capped so a
            // long conversation does not push the rest of the page down.
            widget ? "min-h-0 flex-1" : "max-h-[28rem]",
          )}
          aria-live="polite"
          onScroll={(event) => {
            const box = event.currentTarget;
            stickToBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
          }}
        >
          {turns.map((turn, index) => (
            <div key={index} className="flex flex-col gap-1.5">
              <p className="text-caption font-semibold text-primary">
                {turn.role === "user" ? t("you") : t("assistant")}
              </p>

              {turn.role === "user" ? (
                <p className="whitespace-pre-wrap text-body text-ink">{turn.content}</p>
              ) : (
                <>
                  {turn.content !== "" && (
                    <p className="whitespace-pre-wrap text-body text-ink">{turn.content}</p>
                  )}

                  {turn.status === "streaming" && (
                    <p className="flex items-center gap-2 text-body text-muted">
                      <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                      {turn.content === "" ? t("thinking") : ""}
                    </p>
                  )}

                  {turn.status === "error" && (
                    <ErrorState
                      inline
                      code={turn.errorCode}
                      title={tErrors(`code.${turn.errorCode ?? "INTERNAL_ERROR"}`)}
                      actions={<RetryButton onRetry={() => ask(turn.question, index - 1)} />}
                    />
                  )}

                  {turn.status === "done" && turn.content !== "" && (
                    <>
                      <AnswerSources sources={turn.sources} />
                      <FeedbackPrompt
                        universitySlug={universitySlug}
                        locale={locale}
                        question={turn.question}
                        answerExcerpt={turn.content}
                      />
                    </>
                  )}

                  {/* The no-information answer points at the university's own site, so that is where
                      the reader goes next: it is the one link in the panel that is not a retrieved
                      page, and the sentence above it says so. */}
                  {turn.status === "done" && turn.sources.length === 0 && (
                    <a
                      href={websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(
                        "inline-flex w-fit items-center gap-1.5 text-label text-primary",
                        "underline-offset-2 hover:underline",
                      )}
                    >
                      {t("openOfficial")}
                      <ExternalLink aria-hidden="true" className="size-3.5" />
                    </a>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-label text-muted">{tAskAi("tryAsking")}</span>
        {suggestions.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            disabled={busy}
            onClick={() => ask(suggestion)}
            className="rounded-pill bg-primary-soft px-3 py-1.5 text-label text-primary transition-colors hover:bg-primary/15 disabled:opacity-60"
          >
            {suggestion}
          </button>
        ))}
      </div>

      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void ask(input);
        }}
      >
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          maxLength={CHAT_MAX_MESSAGE_CHARS}
          placeholder={t("placeholder")}
          aria-label={t("placeholder")}
          /**
           * Enter sends, explicitly.
           *
           * The form's own submit already covers the button, but relying on the browser's *implicit*
           * submission for Enter proved unreliable — measured in the app's own browser: the keydown
           * arrives and the submit event never fires, so a question typed and entered goes nowhere.
           * `preventDefault` is what keeps this from double-sending where implicit submission does
           * work, and the composition guard is for Persian input methods, where Enter is how a word is
           * committed and must not send a half-typed question.
           */
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void ask(input);
          }}
          className="h-11 min-w-0 flex-1 rounded-md border border-border bg-surface px-3 text-body text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        />
        <Button type="submit" disabled={busy || input.trim() === ""} aria-label={t("send")}>
          <Send aria-hidden="true" className="size-4 rtl:-scale-x-100" />
          <span className="hidden sm:inline">{t("send")}</span>
        </Button>
      </form>

      <div className="flex flex-col gap-1 border-t border-border pt-3">
        <p className="text-caption text-muted">{t("sensitive")}</p>
        <p className="text-caption text-muted">{t("confirm")}</p>
        <a
          href={websiteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex w-fit items-center gap-1.5 text-label text-primary hover:underline"
        >
          {websiteUrl}
          <ExternalLink aria-hidden="true" className="size-3.5" />
        </a>
      </div>
    </section>
  );
}
