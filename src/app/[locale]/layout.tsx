import type { Metadata } from "next";
import { Inter, Vazirmatn } from "next/font/google";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChatWidget } from "@/components/chat/ChatWidget";
import { AppHeader } from "@/components/layout/AppHeader";
import { Footer } from "@/components/layout/Footer";
import { Toaster } from "@/components/ui/toaster";
import { routing } from "@/i18n/routing";
import "../globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const vazirmatn = Vazirmatn({
  subsets: ["arabic", "latin"],
  variable: "--font-vazirmatn",
  display: "swap",
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};

  const t = await getTranslations({ locale, namespace: "Metadata" });

  return {
    title: t("title"),
    description: t("description"),
  };
}

export default async function LocaleLayout({
  children,
  params,
}: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  setRequestLocale(locale);

  const isRtl = locale === "fa";

  return (
    <html
      lang={locale}
      dir={isRtl ? "rtl" : "ltr"}
      className={`${inter.variable} ${vazirmatn.variable}`}
    >
      <body className="min-h-screen antialiased">
        <NextIntlClientProvider>
          {/* The header reads the current query string (to carry filters across a
              language switch), so it needs a Suspense boundary of its own. */}
          <Suspense fallback={<div className="sticky top-0 z-40 h-[var(--app-header-h)] border-b border-border bg-surface" />}>
            <AppHeader />
          </Suspense>
          {children}
          <Footer />
          {/* The assistant, as a floating button on every page. It takes the university from the URL,
              so it is the same one conversation whether it is opened here or from the Ask AI tab.
              It reads `usePathname`, which under `cacheComponents` has to sit in a Suspense boundary
              of its own — the same reason the header has one. */}
          <Suspense fallback={null}>
            <ChatWidget />
          </Suspense>
          <Toaster />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
