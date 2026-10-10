import { z } from "zod";
import { docTypeSchema, httpUrlSchema, localeSchema, slugSchema } from "./common";

/* ------------------------------------------------------------------ *
 * /api/chat and /api/chat/feedback
 * ------------------------------------------------------------------ */

export const CHAT_MAX_MESSAGES = 12;
export const CHAT_MAX_MESSAGE_CHARS = 1000;
export const CHAT_RATE_LIMIT = { windowSeconds: 60, maxRequests: 10 } as const;

/** i18n key of the sentence used when the retrieved text has no answer. */
export const CHAT_NO_ANSWER_KEY = "chat.answer.noInformation";

export const chatRoleSchema = z.enum(["user", "assistant"]);
export type ChatRole = z.infer<typeof chatRoleSchema>;

export const chatMessageSchema = z.object({
  role: chatRoleSchema,
  content: z.string().trim().min(1).max(CHAT_MAX_MESSAGE_CHARS),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const chatRequestSchema = z
  .object({
    universitySlug: slugSchema, // the chat only ever answers about this university
    locale: localeSchema,
    messages: z.array(chatMessageSchema).min(1).max(CHAT_MAX_MESSAGES),
  })
  .refine((value) => value.messages.at(-1)?.role === "user", {
    message: "the last message must come from the user",
    path: ["messages"],
  });
export type ChatRequest = z.infer<typeof chatRequestSchema>;

/** One retrieved official document the answer is allowed to use. */
export const chatSourceSchema = z.object({
  sourceUrl: httpUrlSchema,
  title: z.string().min(1).max(200),
  docType: docTypeSchema,
});
export type ChatSource = z.infer<typeof chatSourceSchema>;

/**
 * The first part of the stream: the sources that were retrieved for this
 * question. The UI shows them under the answer, so the user can check them.
 */
export const chatStreamMetaSchema = z.object({
  type: z.literal("sources"),
  sources: z.array(chatSourceSchema).max(10),
});
export type ChatStreamMeta = z.infer<typeof chatStreamMetaSchema>;

export const chatFeedbackRequestSchema = z.object({
  universitySlug: slugSchema,
  locale: localeSchema,
  rating: z.enum(["helpful", "not_helpful"]),
  question: z.string().trim().min(1).max(CHAT_MAX_MESSAGE_CHARS),
  answerExcerpt: z.string().trim().max(300).optional(),
  comment: z.string().trim().max(500).optional(),
});
export type ChatFeedbackRequest = z.infer<typeof chatFeedbackRequestSchema>;

export const chatFeedbackResponseSchema = z.object({ ok: z.literal(true) });
export type ChatFeedbackResponse = z.infer<typeof chatFeedbackResponseSchema>;
