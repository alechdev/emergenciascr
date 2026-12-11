import {
  type CostaRicaDateFormatOptions,
  formatCostaRicaDate
} from "@emergenciascr/lib/costa-rica-time";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Fragment } from "react";

import { DesktopPageToolbar } from "@/features/shared/layout/desktop-page-toolbar";
import { MobilePageHeader } from "@/features/shared/layout/mobile-page-header";
import { nonOperativeStationSummaryQueryOptions } from "@/features/stations/functions/get-non-operative-station-summary";

import type { NonOperativeStationSummary } from "@/features/stations/functions/get-non-operative-station-summary";
import type { StationProfile } from "@/features/stations/functions/get-station-profile";

const LOCALE = "es-CR";

const narrativeDateFormat: CostaRicaDateFormatOptions = {
  day: "numeric",
  month: "long",
  year: "numeric"
};

interface NonOperativeStationPageProps {
  station: StationProfile;
}

export function NonOperativeStationPage({ station }: NonOperativeStationPageProps) {
  const { data: summary } = useSuspenseQuery(
    nonOperativeStationSummaryQueryOptions({ name: station.name })
  );

  return (
    <>
      <MobilePageHeader
        backTo="/estaciones"
        title={station.displayName}
      />

      <article className="mx-auto flex w-full max-w-2xl flex-col gap-10 pt-6 pb-28 sm:pt-10">
        <header>
          <DesktopPageToolbar
            backTo="/estaciones"
            backLabel="Estaciones"
            className="mb-8"
          />
          <h1 className="font-serif text-4xl leading-[1.08] tracking-tight text-balance sm:text-5xl">
            {station.displayName}
          </h1>
        </header>

        <section className="incident-prose">
          <p>
            {station.displayName} figura en el sistema del Cuerpo de Bomberos de Costa Rica como una
            estación no operativa, por lo que no forma parte de la red regular de atención de
            emergencias.
          </p>

          <ActivityParagraph summary={summary} />

          <ContextParagraph summary={summary} />

          {station.address && (
            <>
              <p>En los registros oficiales aparece ubicada en:</p>
              <blockquote className="text-base text-foreground">{station.address}</blockquote>
            </>
          )}
        </section>

        <footer className="border-t border-border/60 pt-6 text-sm text-muted-foreground">
          <Link
            to="/estaciones"
            search={{
              page: 1,
              status: "operative",
              sort: "key-asc"
            }}
            className="underline decoration-border underline-offset-4 transition-colors hover:text-foreground hover:decoration-foreground">
            Ver estaciones operativas
          </Link>
        </footer>
      </article>
    </>
  );
}

function formatIncidentCount(count: number): string {
  return count === 1 ? "un incidente" : `${count.toLocaleString(LOCALE)} incidentes`;
}

function ActivityParagraph({ summary }: { summary: NonOperativeStationSummary }) {
  const { yearIncidentCount, totalIncidentCount, lastIncident } = summary;

  if (totalIncidentCount === 0) {
    return (
      <p>
        En el último año no ha sido despachada a ningún incidente y tampoco cuenta con despachos en
        el historial registrado.
      </p>
    );
  }

  const lastIncidentDate = lastIncident ? new Date(lastIncident.incidentTimestamp) : null;

  return (
    <p>
      {yearIncidentCount > 0 ? (
        <>
          En el último año ha sido despachada a {formatIncidentCount(yearIncidentCount)}
          {totalIncidentCount > yearIncidentCount && (
            <>, sumando {totalIncidentCount.toLocaleString(LOCALE)} en todo el registro histórico</>
          )}
          .
        </>
      ) : (
        <>
          En el último año no ha sido despachada a ningún incidente, aunque en el registro histórico
          acumula {formatIncidentCount(totalIncidentCount)}.
        </>
      )}
      {lastIncident && lastIncidentDate && (
        <>
          {" "}
          Su despacho más reciente ocurrió el{" "}
          <time dateTime={lastIncidentDate.toISOString()}>
            {formatCostaRicaDate(lastIncidentDate, narrativeDateFormat)}
          </time>
          , en un reporte de{" "}
          <Link
            to="/incidentes/$slug"
            params={{ slug: lastIncident.slug }}>
            {lastIncident.title}
          </Link>
          .
        </>
      )}
    </p>
  );
}

function ContextParagraph({ summary }: { summary: NonOperativeStationSummary }) {
  const { totalIncidentCount, vehicleCount, mostCommonIncidentType, topCollaborations } = summary;
  const showMostCommonType = totalIncidentCount >= 3 && Boolean(mostCommonIncidentType);

  return (
    <p>
      {vehicleCount > 0
        ? `Actualmente cuenta con ${
            vehicleCount === 1
              ? "una unidad registrada"
              : `${vehicleCount.toLocaleString(LOCALE)} unidades registradas`
          } a su cargo.`
        : "Actualmente no cuenta con unidades asignadas."}
      {showMostCommonType && (
        <> El tipo de emergencia más frecuente en sus registros es "{mostCommonIncidentType}".</>
      )}
      {topCollaborations.length > 0 && (
        <>
          {" "}
          Cuando ha participado en emergencias junto a otras sedes, suele coincidir con{" "}
          {topCollaborations.length === 1 ? "la estación " : "las estaciones "}
          {topCollaborations.map((station, index) => {
            const isLast = index === topCollaborations.length - 1;
            const isSecondLast = index === topCollaborations.length - 2;

            return (
              <Fragment key={station.name}>
                <Link
                  to="/estaciones/$name"
                  params={{ name: station.name }}>
                  {station.displayName}
                </Link>
                {!isLast && (isSecondLast ? " y " : ", ")}
              </Fragment>
            );
          })}
          .
        </>
      )}
    </p>
  );
}
