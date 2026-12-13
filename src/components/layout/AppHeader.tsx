import { Logo } from "./Logo";
import { LocaleSwitcher } from "./LocaleSwitcher";
import { MobileMenu } from "./MobileMenu";
import { NavLinks } from "./NavLinks";

/**
 * App header. Desktop: logo + nav + language pill on one row.
 * Below `lg`: logo, language pill and a menu button on one row; the links open in a panel
 * (see `MobileMenu`), because four links no longer fit beside each other on a phone.
 * Everything is laid out with logical properties so the Persian header mirrors.
 *
 * It sticks to the top of the viewport while the page scrolls, so the navigation is always in reach.
 * Its height is `--app-header-h` (globals.css): other sticky elements offset themselves by it, and
 * `scroll-padding-top` uses it so an in-page jump does not land underneath the header.
 */
export function AppHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
      <div className="relative mx-auto flex max-w-[1312px] items-center justify-between gap-4 px-4 py-3 lg:gap-6 lg:px-6 lg:py-4">
        <Logo />
        <NavLinks className="hidden lg:block" />
        <div className="flex items-center gap-2">
          <LocaleSwitcher />
          <div className="lg:hidden">
            <MobileMenu />
          </div>
        </div>
      </div>
    </header>
  );
}
