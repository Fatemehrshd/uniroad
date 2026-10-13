import { getTranslations } from "next-intl/server";
import { ErrorState } from "@/components/states/ErrorState";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

/**
 * The 404 screen, shared by `[locale]/not-found.tsx` and the university page.
 *
 * The university page renders it **directly** for an unknown slug instead of throwing
 * `notFound()`. In a partially prerendered route a thrown `notFound()` reaches the browser
 * only through the client payload, so the screen needed JavaScript; returned as JSX it is
 * part of the streamed document and the reader sees it immediately.
 *
 * It also tells crawlers this is a miss: the response status is `200` here, so `noindex` is
 * the honest signal until phase 5 makes the status hard.
 */
export async function NotFoundState() {
  const t = await getTranslations("Errors");

  return (
    <>
      <meta name="robots" content="noindex" />
      <ErrorState
        code="404"
        title={t("notFound.title")}
        description={t("notFound.body")}
        actions={
          <Link href="/" className={buttonVariants({ variant: "outline", size: "lg" })}>
            {t("goHome")}
          </Link>
        }
      />
    </>
  );
}
