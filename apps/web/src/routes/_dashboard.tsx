import { createFileRoute, Outlet } from "@tanstack/react-router";

import { Footer } from "@/features/shared/layout/footer";

export const Route = createFileRoute("/_dashboard")({
  component: DashboardLayout
});

function DashboardLayout() {
  return (
    <>
      <main className="sm:pt-(--app-header-height)">
        <div className="mx-auto min-h-dvh max-w-6xl px-4 pt-2 sm:min-h-[calc(100dvh-var(--app-header-height))] sm:px-6 sm:pt-8 xl:px-0">
          <Outlet />
        </div>
      </main>
      <Footer />
    </>
  );
}
