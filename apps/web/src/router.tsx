import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";

import "@/lib/api-config";
import { routeTree } from "./routeTree.gen";

const liveDemo = import.meta.env.DEV && import.meta.env.VITE_FAKE_LIVE === "1";

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: liveDemo ? { queries: { refetchInterval: 15_000 } } : undefined
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },

    scrollRestoration: true,
    defaultPreloadStaleTime: 0
  });

  setupRouterSsrQueryIntegration({
    router,
    queryClient
  });

  return router;
};

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
