import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_dashboard/admin/backfill")({
  head: () => ({
    meta: [{ title: "Backfill | Emergencias CR" }, { name: "robots", content: "noindex, nofollow" }]
  }),
  component: BackfillPage
});

type Counts = Record<string, number>;
type Run = {
  id: number;
  fromDate: string;
  toDate: string;
  status: "pending" | "running" | "paused" | "cancelled" | "completed" | "failed";
  createdAt: string;
  days: Counts;
  items: Counts;
};
type Day = { id: number; day: string; status: string; lastError: string | null };
type Action = "pause" | "resume" | "cancel" | "retry";

class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  headers.set("Content-Type", "application/json");
  const response = await fetch(`/api/admin${path}`, { ...options, headers });
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new ApiError(response.status, result.message ?? "No se pudo completar la solicitud.");
  return result as T;
}

const statusLabels: Record<Run["status"], string> = {
  pending: "Pendiente",
  running: "En curso",
  paused: "Pausado",
  cancelled: "Cancelado",
  completed: "Completado",
  failed: "Con errores"
};
const count = (counts: Counts, ...keys: string[]) =>
  keys.reduce((total, key) => total + (counts[key] ?? 0), 0);

function BackfillPage() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const runs = useQuery({
    queryKey: ["admin-backfills"],
    queryFn: () => request<{ runs: Run[] }>("/backfills"),
    retry: false,
    refetchInterval: (query) => (query.state.error ? false : 5000)
  });
  const details = useQuery({
    queryKey: ["admin-backfill", selected],
    queryFn: () =>
      request<{ days: Day[]; errors: { lastError: string | null }[] }>(`/backfills/${selected}`),
    enabled: selected !== null && !runs.error,
    refetchInterval: 5000,
    retry: false
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin-backfills"] });
  const login = useMutation({
    mutationFn: () => request("/session", { method: "POST", body: JSON.stringify({ token }) }),
    onSuccess: async () => {
      setToken("");
      await refresh();
    }
  });
  const logout = useMutation({
    mutationFn: () => request("/session", { method: "DELETE" }),
    onSuccess: async () => {
      setSelected(null);
      queryClient.removeQueries({ queryKey: ["admin-backfill"] });
      await refresh();
    }
  });
  const create = useMutation({
    mutationFn: () => request("/backfills", { method: "POST", body: JSON.stringify({ from, to }) }),
    onSuccess: refresh
  });
  const action = useMutation({
    mutationFn: ({ id, action }: { id: number; action: Action }) =>
      request(`/backfills/${id}/actions`, {
        method: "POST",
        body: JSON.stringify({ action })
      }),
    onSuccess: async () => {
      await refresh();
      await queryClient.invalidateQueries({ queryKey: ["admin-backfill"] });
    }
  });
  const unauthenticated = runs.error instanceof ApiError && runs.error.status === 401;
  const errorMessage = (error: unknown) =>
    error instanceof Error ? error.message : "Ocurrió un error.";

  if (unauthenticated) {
    return (
      <section className="mx-auto max-w-md py-10">
        <p className="text-sm text-muted-foreground">Administración</p>
        <h1 className="mt-2 text-3xl font-bold">Acceso al backfill</h1>
        <p className="mt-3 text-muted-foreground">
          Ingresá el token de administración para continuar.
        </p>
        <form
          className="mt-8 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            login.mutate();
          }}>
          <label
            className="block text-sm font-medium"
            htmlFor="admin-token">
            Token de administración
          </label>
          <Input
            id="admin-token"
            type="password"
            autoComplete="current-password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            required
          />
          {login.error && (
            <p
              role="alert"
              className="text-sm text-destructive">
              {errorMessage(login.error)}
            </p>
          )}
          <Button
            type="submit"
            disabled={login.isPending}>
            {login.isPending ? "Ingresando…" : "Ingresar"}
          </Button>
        </form>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-5xl pb-16">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-6">
        <div>
          <p className="text-sm text-muted-foreground">Administración</p>
          <h1 className="mt-1 text-3xl font-bold">Backfill de incidentes</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Consultá SIGAE por día y actualizá todos los incidentes del período. El trabajo continúa
            aunque cerrés esta página.
          </p>
        </div>
        {runs.data && (
          <Button
            variant="outline"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}>
            Cerrar sesión
          </Button>
        )}
      </div>
      {runs.isPending && (
        <p
          className="py-8 text-muted-foreground"
          role="status">
          Cargando trabajos…
        </p>
      )}
      {runs.error && !unauthenticated && (
        <div className="py-8">
          <p
            role="alert"
            className="text-destructive">
            {errorMessage(runs.error)}
          </p>
          <Button
            className="mt-4"
            variant="outline"
            onClick={() => void runs.refetch()}>
            Reintentar
          </Button>
        </div>
      )}
      {runs.data && (
        <>
          <form
            className="grid gap-4 border-b py-6 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              create.mutate();
            }}>
            <label className="grid gap-2 text-sm font-medium">
              Desde
              <Input
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
                required
              />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              Hasta
              <Input
                type="date"
                value={to}
                min={from || undefined}
                onChange={(event) => setTo(event.target.value)}
                required
              />
            </label>
            <Button
              type="submit"
              disabled={create.isPending}>
              {create.isPending ? "Iniciando…" : "Iniciar backfill"}
            </Button>
            {create.error && (
              <p
                role="alert"
                className="text-sm text-destructive sm:col-span-3">
                {errorMessage(create.error)}
              </p>
            )}
          </form>
          <div className="flex items-baseline justify-between gap-4 pt-8">
            <h2 className="text-xl font-bold">Trabajos</h2>
            <span className="text-sm text-muted-foreground">Actualización automática</span>
          </div>
          {action.error && (
            <p
              role="alert"
              className="mt-4 text-sm text-destructive">
              {errorMessage(action.error)}
            </p>
          )}
          {runs.data.runs.length === 0 && (
            <p className="py-8 text-muted-foreground">
              Todavía no hay trabajos. Elegí un período para comenzar.
            </p>
          )}
          <div className="mt-4 divide-y border-y">
            {runs.data.runs.map((run) => {
              const dayTotal = count(run.days, "pending", "running", "completed", "failed");
              const itemTotal = count(
                run.items,
                "pending",
                "running",
                "completed",
                "partial",
                "failed"
              );
              const finishedItems = count(run.items, "completed", "partial", "failed");
              return (
                <article
                  key={run.id}
                  className="space-y-4 py-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <button
                        type="button"
                        className="text-left font-bold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                        aria-expanded={selected === run.id}
                        onClick={() => setSelected(selected === run.id ? null : run.id)}>
                        {run.fromDate} — {run.toDate}
                      </button>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Trabajo #{run.id} · {statusLabels[run.status]}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(run.status === "running" || run.status === "pending") && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={action.isPending}
                          onClick={() => action.mutate({ id: run.id, action: "pause" })}>
                          Pausar
                        </Button>
                      )}
                      {run.status === "paused" && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={action.isPending}
                          onClick={() => action.mutate({ id: run.id, action: "resume" })}>
                          Reanudar
                        </Button>
                      )}
                      {run.status === "failed" && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={action.isPending}
                          onClick={() => action.mutate({ id: run.id, action: "retry" })}>
                          Reintentar errores
                        </Button>
                      )}
                      {["pending", "running", "paused"].includes(run.status) && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={action.isPending}
                          onClick={() => action.mutate({ id: run.id, action: "cancel" })}>
                          Cancelar
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="grid gap-3 text-sm sm:grid-cols-2">
                    <div>
                      <div className="flex justify-between gap-3">
                        <span>Consulta por día</span>
                        <span className="text-muted-foreground tabular-nums">
                          {run.days.completed ?? 0} / {dayTotal}
                        </span>
                      </div>
                      <progress
                        className="mt-2 h-1.5 w-full accent-primary"
                        max={dayTotal || 1}
                        value={run.days.completed ?? 0}
                        aria-label={`Días consultados del trabajo ${run.id}`}
                      />
                    </div>
                    <div>
                      <div className="flex justify-between gap-3">
                        <span>Incidentes procesados</span>
                        <span className="text-muted-foreground tabular-nums">
                          {finishedItems} / {itemTotal} encontrados
                        </span>
                      </div>
                      <progress
                        className="mt-2 h-1.5 w-full accent-primary"
                        max={itemTotal || 1}
                        value={finishedItems}
                        aria-label={`Incidentes procesados del trabajo ${run.id}`}
                      />
                    </div>
                  </div>
                  {(count(run.days, "failed") > 0 || count(run.items, "failed", "partial") > 0) && (
                    <p className="text-sm text-destructive">
                      {run.days.failed ?? 0} días fallidos · {run.items.failed ?? 0} incidentes
                      fallidos · {run.items.partial ?? 0} parciales
                    </p>
                  )}
                  {selected === run.id && (
                    <div className="border-l-2 pl-4 text-sm">
                      {details.isPending ? (
                        <p role="status">Cargando detalle…</p>
                      ) : details.error ? (
                        <p
                          role="alert"
                          className="text-destructive">
                          {errorMessage(details.error)}
                        </p>
                      ) : (
                        <>
                          <p className="text-muted-foreground">
                            El total de incidentes aumenta mientras se consultan los días.
                          </p>
                          {details.data?.days
                            .filter((day) => day.status === "failed")
                            .map((day) => (
                              <p
                                key={day.id}
                                className="mt-2 text-destructive">
                                {day.day}: {day.lastError ?? "Error al consultar SIGAE"}
                              </p>
                            ))}
                          {Array.from(
                            new Set(
                              details.data?.errors.map((item) => item.lastError).filter(Boolean)
                            )
                          ).map((error) => (
                            <p
                              key={error}
                              className="mt-2 break-words text-destructive">
                              {error}
                            </p>
                          ))}
                          {(details.data?.errors.length ?? 0) >= 100 && (
                            <p className="mt-2 text-muted-foreground">
                              Se muestran los primeros 100 errores.
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
