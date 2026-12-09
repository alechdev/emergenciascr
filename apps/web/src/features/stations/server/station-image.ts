import { glass } from "@dicebear/collection";
import { createAvatar } from "@dicebear/core";

import {
  buildImgproxyUrl as buildImgproxyUrlBase,
  buildOriginalSourceUrl as buildOriginalSourceUrlBase
} from "@/features/shared/server/imgproxy";
import { existsInS3, getFromS3 } from "@/features/shared/server/s3";

const IMAGE_EXTENSIONS = ["jpg", "jpeg", "png"] as const;
const IMAGE_SIZE = { width: 800, height: 600 };
const DICEBEAR_SIZE = 800;

type ImageExtension = (typeof IMAGE_EXTENSIONS)[number];

const CONTENT_TYPE_MAP: Record<ImageExtension, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png"
};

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

function createDicebearAvatar(seed: string): string {
  return createAvatar(glass, { seed, size: DICEBEAR_SIZE }).toString();
}

export {
  buildImgproxyUrl,
  buildOriginalSourceUrl,
  createDicebearAvatar,
  getStationImage,
  stationHasImageInS3
};
