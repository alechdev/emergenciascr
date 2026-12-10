import { HeaderNav } from "@/features/shared/layout/header-nav";
import { Logo } from "@/features/shared/layout/logo";

export function Header() {
  return (
    <header className="app-header rail-divider-bottom fixed inset-x-0 top-0 hidden shrink-0 items-center bg-background px-6 sm:flex">
      <div className="mx-auto flex h-full w-full max-w-6xl items-center justify-between gap-3">
        <Logo />
        <HeaderNav />
      </div>
    </header>
  );
}
