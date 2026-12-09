import {
  buildImgproxyUrl as buildImgproxyUrlBase,
  buildOriginalSourceUrl as buildOriginalSourceUrlBase
} from "@/features/shared/server/imgproxy";
import { existsInS3 } from "@/features/shared/server/s3";

const IMAGE_SIZE = 256;

function getS3Key(code: string): string {
  return `types/${code}.png`;
}

/** "6.1.1.2.1" -> ["6.1.1.2", "6.1.1", "6.1", "6"] */
function getParentCodes(code: string): string[] {
  const parts = code.split(".");
  const parents: string[] = [];

  for (let i = parts.length - 1; i > 0; i--) {
    parents.push(parts.slice(0, i).join("."));
  }

  return parents;
}

async function findAvailableImageCode(code: string): Promise<string | null> {
  if (await existsInS3(getS3Key(code))) {
    return code;
  }

  for (const parentCode of getParentCodes(code)) {
    if (await existsInS3(getS3Key(parentCode))) {
      return parentCode;
    }
  }

  return null;
}

function buildOriginalSourceUrl(code: string): string {
  return buildOriginalSourceUrlBase(`types/${code}/image/original`);
}

function buildImgproxyUrl(sourceUrl: string): string {
  return buildImgproxyUrlBase(sourceUrl, { width: IMAGE_SIZE, height: IMAGE_SIZE });
}

export {
  buildImgproxyUrl,
  buildOriginalSourceUrl,
  findAvailableImageCode,
  getParentCodes,
  getS3Key
};
