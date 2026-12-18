import {
  buildImgproxyUrl as buildImgproxyUrlBase,
  buildOriginalSourceUrl as buildOriginalSourceUrlBase
} from "@/features/shared/server/imgproxy";
import { getMapboxAccessToken } from "@/features/shared/server/media-env";

const MAPBOX_CONFIG = {
  zoom: 15.73,
  bearing: 0,
  pitch: 39,
  width: 640,
  height: 360
};

function buildMapboxUrl(latitude: number, longitude: number): string {
  const { zoom, bearing, pitch, width, height } = MAPBOX_CONFIG;
  const marker = `pin-s+ff3b30(${longitude},${latitude})`;
  return `https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/static/${marker}/${longitude},${latitude},${zoom},${bearing},${pitch}/${width}x${height}@2x?access_token=${getMapboxAccessToken()}`;
}

function buildOriginalSourceUrl(incidentId: number, version: string): string {
  return buildOriginalSourceUrlBase(`incidents/${incidentId}/map/original/${version}`);
}

const ALLOWED_MAP_WIDTHS = {
  640: { width: 640, height: 360 },
  1280: { width: 1280, height: 720 }
} as const;

type AllowedMapWidth = keyof typeof ALLOWED_MAP_WIDTHS;

function parseMapImageWidth(rawWidth: string | null): AllowedMapWidth {
  if (rawWidth === "640") return 640;
  return 1280;
}

function buildImgproxyUrl(sourceUrl: string, requestedWidth: AllowedMapWidth = 1280): string {
  const { width, height } = ALLOWED_MAP_WIDTHS[requestedWidth];
  return buildImgproxyUrlBase(sourceUrl, { width, height });
}

export { buildImgproxyUrl, buildMapboxUrl, buildOriginalSourceUrl, parseMapImageWidth };
