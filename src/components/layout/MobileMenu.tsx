"use client";

import { Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { NavLinks } from "./NavLinks";

/**
 * The navigation below `lg`: a menu button that opens the links as a stacked panel under the header.
 *
 * With four destinations the old always-visible row wrapped onto two lines on a 390px phone, in Persian
 * especially. The panel closes when a link is followed, on Escape, and when the window grows to the
 * desktop layout, where the inline links take over.
 */
export function MobileMenu() {
  const t = useTranslations("Nav");
  const [open, setOpen] = useState(false);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const desktop = window.matchMedia("(min-width: 1024px)");
    const onResize = () => {
      if (desktop.matches) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    desktop.addEventListener("change", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      desktop.removeEventListener("change", onResize);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? t("closeMenu") : t("openMenu")}
        onClick={() => setOpen((value) => !value)}
        className="grid size-10 place-items-center rounded-md text-ink hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        {open ? <X aria-hidden="true" className="size-5" /> : <Menu aria-hidden="true" className="size-5" />}
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="absolute inset-x-0 top-full border-b border-border bg-surface px-4 py-3 shadow-sm"
      >
        <NavLinks orientation="vertical" onNavigate={() => setOpen(false)} />
      </div>
    </>
  );
}
