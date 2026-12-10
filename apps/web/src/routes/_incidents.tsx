import { Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_incidents")({
  component: MapLayout
});

function MapLayout() {
  return (
    <div className="sm:pt-(--app-header-height)">
      <Outlet />
    </div>
  );
}
