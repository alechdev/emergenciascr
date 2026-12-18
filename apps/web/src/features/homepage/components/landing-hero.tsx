import { Link } from "@tanstack/react-router";

import { Logo } from "@/features/shared/layout/logo";
import { buttonVariants } from "@/features/shared/ui/button";

export function LandingHero() {
  return (
    <section className="pt-2 pb-2 sm:pt-6">
      {/* Non-sticky mobile brand mark — scrolls away naturally */}
      <div className="mb-5 sm:hidden">
        <Logo />
      </div>

      <h1 className="max-w-[22ch] font-sans text-3xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl lg:text-[3.35rem]">
        Incidentes de Bomberos
        <br />
        en Costa Rica
      </h1>

      <p className="mt-4 max-w-[48ch] text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg">
        Despachos recientes, estaciones y tiempos de respuesta del Cuerpo de Bomberos en todo el
        país.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link
          to="/incidentes"
          className={buttonVariants({
            size: "lg"
          })}>
          Ver incidentes
        </Link>

        <Link
          to="/estaciones"
          search={{
            status: "operative",
            sort: "key-asc"
          }}
          className={buttonVariants({
            variant: "outline",
            size: "lg"
          })}>
          Explorar estaciones
        </Link>
      </div>
    </section>
  );
}
