import { GraduationCap } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

/** Logo mark (indigo square + graduation cap) and the `uniroad` wordmark. */
export async function Logo() {
  const t = await getTranslations("Brand");

  return (
    <Link
      href="/"
      className="inline-flex items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <span className="grid size-9 place-items-center rounded-md bg-primary text-white">
        <GraduationCap aria-hidden="true" className="size-5" />
      </span>
      {/* The wordmark is always Latin, even inside the Persian UI. */}
      <span className="text-h3 font-bold text-primary" dir="ltr" translate="no">
        {t("name")}
      </span>
    </Link>
  );
}
