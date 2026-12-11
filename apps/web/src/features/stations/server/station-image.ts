import { glass } from "@dicebear/collection";
import { createAvatar } from "@dicebear/core";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  buildImgproxyUrl as buildImgproxyUrlBase,
  buildOriginalSourceUrl as buildOriginalSourceUrlBase
} from "@/features/shared/server/imgproxy";
import { existsInS3, getFromS3 } from "@/features/shared/server/s3";

const IMAGE_EXTENSIONS = ["jpg", "jpeg", "png"] as const;
const IMAGE_SIZE = { width: 800, height: 600 };
const DICEBEAR_SIZE = 800;
const SAFE_STATION_KEY_RE = /^[A-Za-z0-9_-]+$/;

export type StationBannerVariant = "desktop" | "mobile";

type ImageExtension = (typeof IMAGE_EXTENSIONS)[number];

const CONTENT_TYPE_MAP: Record<ImageExtension, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png"
};

function isMissingFileError(error: unknown): boolean {
  return error instanceof Error && (error as NodeJS.ErrnoException).code === "ENOENT";
}

function buildImgproxyUrl(sourceUrl: string): string {
  return buildImgproxyUrlBase(sourceUrl, IMAGE_SIZE);
}

function buildOriginalSourceUrl(stationName: string): string {
  const encodedName = encodeURIComponent(stationName.trim());
  return buildOriginalSourceUrlBase(`stations/${encodedName}/image/original`);
}

async function getStationImage(
  stationKey: string
): Promise<{ buffer: Buffer; contentType: string } | null> {
  for (const ext of IMAGE_EXTENSIONS) {
    const image = await getFromS3(`stations/${stationKey}.${ext}`);
    if (image) {
      return { buffer: image, contentType: CONTENT_TYPE_MAP[ext] };
    }
  }

  return null;
}

async function stationHasImageInS3(stationKey: string): Promise<boolean> {
  for (const ext of IMAGE_EXTENSIONS) {
    if (await existsInS3(`stations/${stationKey}.${ext}`)) {
      return true;
    }
  }

  return false;
}

async function getStationBannerAsset(
  stationKey: string,
  variant: StationBannerVariant = "desktop"
): Promise<Buffer | null> {
  const normalizedKey = stationKey.trim();
  if (!SAFE_STATION_KEY_RE.test(normalizedKey)) {
    return null;
  }

  const filename = variant === "mobile" ? `${normalizedKey}-mobile.webp` : `${normalizedKey}.webp`;
  const candidates = [
    join(process.cwd(), "public", "assets", "stations", filename),
    join(process.cwd(), "dist", "client", "assets", "stations", filename),
    join(process.cwd(), "apps", "web", "public", "assets", "stations", filename)
  ];

  for (const candidate of candidates) {
    try {
      return await readFile(candidate);
    } catch (error) {
      // A missing variant in this deployment layout is expected; permission and
      // I/O failures are not, and should not silently degrade to the fallback.
      if (!isMissingFileError(error)) {
        throw error;
      }
    }
  }

  return null;
}

function createDicebearAvatar(seed: string): string {
  return createAvatar(glass, { seed, size: DICEBEAR_SIZE }).toString();
}

export {
  buildImgproxyUrl,
  buildOriginalSourceUrl,
  createDicebearAvatar,
  getStationBannerAsset,
  getStationImage,
  stationHasImageInS3
};
