import { formatCostaRicaDate } from "@emergenciascr/lib/costa-rica-time";
import {
  getFirstValidCoordinatePair,
  resolveIncidentCoordinates,
  toCoordinateNumber
} from "@emergenciascr/lib/incidents/coordinates";
import { formatTypeLabel, getIncidentHeadline } from "@emergenciascr/lib/spelling/incident-text";
import { ImageResponse } from "takumi-js/response";

import {
  buildIncidentBadgeSvgDataUrl,
  buildMinimalOgCanvasDataUrl,
  getIncidentTypeOgHex,
  loadOgAssets,
  OG_COLORS,
  OG_SIZE
} from "@/features/shared/server/og-shared";
import { getIncidentGlyphKey } from "@/features/shared/ui/incident-type-icon";
import { getIncidentTypeShortLabel } from "@/lib/incident-type-colors";

import type { IncidentStatistics } from "@/features/incidents/server/statistics";
import type { DetailedIncident } from "@emergenciascr/db/queries/incidents";

function truncateText(text: string | null | undefined, maxLength: number): string {
  if (!text) return "";
  const trimmed = text.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return `${trimmed.slice(0, maxLength - 1).trimEnd()}…`;
}

function resolveTypeInfo(incident: NonNullable<DetailedIncident>): {
  code: string | null;
  label: string;
} {
  if (incident.specificIncidentTypeCode && incident.specificIncidentType?.name) {
    return {
      code: incident.specificIncidentTypeCode,
      label: formatTypeLabel(incident.specificIncidentType.name)
    };
  }
  if (incident.specificDispatchIncidentCode && incident.specificDispatchIncidentType?.name) {
    return {
      code: incident.specificDispatchIncidentCode,
      label: formatTypeLabel(incident.specificDispatchIncidentType.name)
    };
  }
  if (incident.incidentCode && incident.incidentType?.name) {
    return {
      code: incident.incidentCode,
      label: formatTypeLabel(incident.incidentType.name)
    };
  }
  if (incident.dispatchIncidentCode && incident.dispatchIncidentType?.name) {
    return {
      code: incident.dispatchIncidentCode,
      label: formatTypeLabel(incident.dispatchIncidentType.name)
    };
  }
  return { code: null, label: "Incidente" };
}

export async function generateOgImage(
  incident: NonNullable<DetailedIncident>,
  _statistics: IncidentStatistics
): Promise<Response> {
  const { fonts, logoDataUrl, costaRicaMap } = await loadOgAssets();

  const { code: typeCode, label: rawTypeLabel } = resolveTypeInfo(incident);
  const accentHex = getIncidentTypeOgHex(typeCode);
  const glyphKey = getIncidentGlyphKey(typeCode);
  const badgeDataUrl = buildIncidentBadgeSvgDataUrl(glyphKey, accentHex, 30);
  const categoryLabel = truncateText(
    rawTypeLabel || getIncidentTypeShortLabel(typeCode, "Incidente"),
    42
  );

  const rawHeadline = getIncidentHeadline(
    incident.importantDetails,
    incident.specificIncidentType?.name,
    incident.incidentType?.name,
    {
      districtName: incident.district?.name,
      cantonName: incident.canton?.name,
      provinceName: incident.province?.name
    }
  );
  const headline = truncateText(rawHeadline, 76);
  const headlineFontSize = headline.length > 52 ? 54 : headline.length > 34 ? 62 : 70;

  const dateDisplay = formatCostaRicaDate(incident.incidentTimestamp, "longDatePaddedTime");

  const fallbackCoords = getFirstValidCoordinatePair([
    {
      latitude: toCoordinateNumber(incident.station?.latitude),
      longitude: toCoordinateNumber(incident.station?.longitude)
    },
    ...(incident.dispatchedStations ?? []).map((entry) => ({
      latitude: toCoordinateNumber(entry.station?.latitude),
      longitude: toCoordinateNumber(entry.station?.longitude)
    }))
  ]);

  const resolvedCoords = resolveIncidentCoordinates({
    incidentId: incident.id,
    latitude: incident.latitude,
    longitude: incident.longitude,
    fallbackLatitude: fallbackCoords?.latitude,
    fallbackLongitude: fallbackCoords?.longitude
  });

  const pin =
    resolvedCoords.latitude != null && resolvedCoords.longitude != null
      ? { latitude: resolvedCoords.latitude, longitude: resolvedCoords.longitude }
      : null;

  const backdropDataUrl = buildMinimalOgCanvasDataUrl({ costaRicaMap, accentHex, pin });

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        overflow: "hidden",
        backgroundColor: OG_COLORS.bg,
        color: OG_COLORS.fg,
        fontFamily: "Allo"
      }}>
      <img
        src={backdropDataUrl}
        width="1200"
        height="630"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%"
        }}
      />

      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 84px"
        }}>
        {/* Top bar: brand mark + optional subtle live status */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between"
          }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <img
              src={logoDataUrl}
              width="28"
              height="28"
              style={{ width: "28px", height: "28px" }}
            />
            <div
              style={{
                display: "flex",
                fontSize: "20px",
                fontWeight: 500,
                letterSpacing: "-0.01em",
                color: OG_COLORS.fg
              }}>
              Emergencias CR
            </div>
          </div>

          {incident.isOpen ? (
            <div style={{ display: "flex", alignItems: "center", gap: "9px" }}>
              <div
                style={{
                  display: "flex",
                  width: "8px",
                  height: "8px",
                  borderRadius: "999px",
                  backgroundColor: OG_COLORS.liveRed
                }}
              />
              <div
                style={{
                  display: "flex",
                  fontFamily: "IBM Plex Mono",
                  fontSize: "14px",
                  fontWeight: 500,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: OG_COLORS.fg
                }}>
                En curso
              </div>
            </div>
          ) : null}
        </div>

        {/* Center editorial focal point */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            maxWidth: "820px"
          }}>
          <div style={{ display: "flex", alignItems: "center", gap: "11px" }}>
            <img
              src={badgeDataUrl}
              width="30"
              height="30"
              style={{ width: "30px", height: "30px" }}
            />
            <div
              style={{
                display: "flex",
                fontSize: "19px",
                fontWeight: 500,
                color: accentHex,
                letterSpacing: "-0.01em"
              }}>
              {categoryLabel}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              fontFamily: "Franziska",
              fontSize: `${headlineFontSize}px`,
              lineHeight: 1.07,
              letterSpacing: "-0.025em",
              color: OG_COLORS.fg
            }}>
            {headline}
          </div>
        </div>

        {/* Quiet bottom line */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: "24px",
            borderTop: `1px solid ${OG_COLORS.border}`
          }}>
          <div
            style={{
              display: "flex",
              fontSize: "17px",
              fontWeight: 400,
              color: OG_COLORS.muted
            }}>
            {dateDisplay}
          </div>

          <div
            style={{
              display: "flex",
              fontFamily: "IBM Plex Mono",
              fontSize: "15px",
              color: OG_COLORS.subtle
            }}>
            emergenciascr.com
          </div>
        </div>
      </div>
    </div>,
    {
      ...OG_SIZE,
      fonts
    }
  );
}
