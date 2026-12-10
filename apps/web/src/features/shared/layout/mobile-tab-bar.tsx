import { Link, useLocation } from "@tanstack/react-router";

import { navItems } from "@/features/shared/layout/nav-items";
import { cn } from "@/lib/utils";

const enabledNavItems = navItems.filter((item) => item.enabled);

export function MobileTabBar() {
  const { pathname } = useLocation();

  const isActive = (url: string) => {
    if (url === "/") {
      return pathname === "/" || pathname === "";
    }
    return pathname === url || pathname.startsWith(`${url}/`);
  };

  return (
    <nav
      aria-label="Navegación principal"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:hidden">
      <div className="pointer-events-auto grid w-full max-w-sm grid-cols-3 items-center gap-1 rounded-full border border-border/80 bg-card/85 bg-linear-to-b from-white/[0.06] to-transparent p-1.5 shadow-(--shadow-tactile-surface) backdrop-blur-xl backdrop-saturate-150">
        {enabledNavItems.map((item) => {
          const active = isActive(item.url);
          const Icon = item.icon;

          return (
            <Link
              key={item.url}
              to={item.url}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-12 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-full px-3 py-1.5 transition-[background-color,color,transform] active:scale-95 motion-reduce:active:scale-100",
                active
                  ? "bg-primary/14 bg-linear-to-b from-white/[0.06] to-transparent text-primary shadow-(--shadow-tactile)"
                  : "text-muted-foreground hover:text-foreground"
              )}>
              <Icon
                size={22}
                weight={active ? "fill" : "regular"}
                aria-hidden="true"
              />
              <span className="text-[11px] leading-none font-medium">{item.title}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
