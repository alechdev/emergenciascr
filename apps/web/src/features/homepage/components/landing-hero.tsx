import { ArrowUpRightIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import { Suspense, lazy } from "react";

import { Logo } from "@/features/shared/layout/logo";
import { buttonVariants } from "@/features/shared/ui/button";

const ParticlesMap = lazy(() => import("@/features/homepage/components/particles-map"));

export function LandingHero() {
  return (
    <section className="relative isolate pt-4 pb-10 sm:py-12">
      {/* Subtle warm top-lit ambient wash — fades to 0% before the container edges */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-12 -z-10 h-80 bg-radial-[ellipse_48%_62%_at_50%_0%] from-primary/12 via-primary/4 to-transparent dark:from-primary/14 dark:via-primary/5"
      />

      {/* Non-sticky mobile brand mark — scrolls away naturally */}
      <div className="mb-6 sm:hidden">
        <Logo />
      </div>

      <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr] lg:items-end">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}>
          <h1 className="max-w-3xl font-sans text-4xl leading-[1.1] font-semibold tracking-tight sm:mt-5 sm:text-5xl lg:text-[3.4rem] lg:leading-[1.06]">
            Incidentes de Bomberos
            <br />
            en Costa Rica
          </h1>

          <p className="mt-4 max-w-xl text-base leading-relaxed text-muted-foreground sm:mt-5 sm:text-lg">
            Historial de despachos, estaciones y tiempos de respuesta del Cuerpo de Bomberos.
          </p>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              to="/incidentes"
              className={buttonVariants({
                size: "lg",
                className: "group"
              })}>
              Ver incidentes
              <ArrowUpRightIcon className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Link>

            <Link
              to="/estaciones"
              search={{
                page: 1,
                status: "operative",
                sort: "key-asc"
              }}
              className={buttonVariants({
                variant: "outline",
                size: "lg"
              })}>
              Explorar estaciones
            </Link>
          </motion.div>
        </motion.div>

        <div className="relative hidden min-h-[360px] overflow-visible pt-14 lg:block">
          <div className="absolute inset-0">
            <Suspense fallback={null}>
              <motion.div
                className="h-full w-full"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 1.6, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}>
                <ParticlesMap
                  interactive
                  className="h-full items-end justify-end p-0 pt-10"
                  canvasClassName="h-auto w-full max-w-[520px] opacity-65 lg:translate-y-8 xl:translate-y-16 [mask-image:radial-gradient(circle_at_45%_50%,black_45%,transparent_82%)]"
                />
              </motion.div>
            </Suspense>
          </div>
        </div>
      </div>
    </section>
  );
}
