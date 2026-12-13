import { Logo } from "./Logo";
import { LocaleSwitcher } from "./LocaleSwitcher";
import { NavLinks } from "./NavLinks";

/**
 * App header. Desktop: logo + nav + language pill on one row.
 * Mobile: the design turns it into two rows — logo and language on top, nav below.
 * Everything is laid out with logical properties so the Persian header mirrors.
 *
 * It sticks to the top of the viewport while the page scrolls, so the navigation is always in reach.
 * Its height is `--app-header-h` (globals.css): other sticky elements offset themselves by it, and
 * `scroll-padding-top` uses it so an in-page jump does not land underneath the header.
 */
export function AppHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
      <div className="mx-auto grid max-w-[1312px] grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3 lg:flex lg:justify-between lg:gap-6 lg:px-6 lg:py-4">
        <Logo />
        <div className="lg:hidden">
          <LocaleSwitcher />
        </div>
        <NavLinks className="col-span-2" />
        <div className="hidden lg:block">
          <LocaleSwitcher />
        </div>
      </div>
    </header>
  );
}
