import { QueryClient } from "@tanstack/react-query";
import { createRouter, ErrorComponent } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";

import { isChunkLoadError, reloadOnceForChunkError } from "@/lib/chunk-reload";

import { routeTree } from "./routeTree.gen";

const liveDemo = import.meta.env.DEV && import.meta.env.VITE_FAKE_LIVE === "1";

const ONE_MINUTE_MS = 60_000;

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: ONE_MINUTE_MS,
        ...(liveDemo ? { refetchInterval: 15_000 } : {})
      }
    }
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },

    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    defaultErrorComponent: ({ error }) => {
      if (isChunkLoadError(error)) {
        const key = error instanceof Error ? error.message : "module-not-found";
        if (reloadOnceForChunkError(key)) {
          return null;
        }
      }

      return <ErrorComponent error={error} />;
    }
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
