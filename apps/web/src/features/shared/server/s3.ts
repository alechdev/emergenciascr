import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";

import { getMediaEnv } from "./media-env";

let cachedClient: S3Client | null = null;

function getS3Client(): S3Client {
  if (!cachedClient) {
    const env = getMediaEnv();
    cachedClient = new S3Client({
      region: "garage",
      endpoint: env.S3_ENDPOINT,
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.S3_KEY_ID,
        secretAccessKey: env.S3_SECRET_KEY
      }
    });
  }

  return cachedClient;
}

export async function existsInS3(key: string): Promise<boolean> {
  try {
    await getS3Client().send(
      new HeadObjectCommand({
        Bucket: getMediaEnv().S3_BUCKET_NAME,
        Key: key
      })
    );
    return true;
  } catch {
    return false;
  }
}

export async function getFromS3(key: string): Promise<Buffer | null> {
  try {
    const response = await getS3Client().send(
      new GetObjectCommand({
        Bucket: getMediaEnv().S3_BUCKET_NAME,
        Key: key
      })
    );

    if (!response.Body) return null;

    const bytes = await response.Body.transformToByteArray();
    return Buffer.from(bytes);
  } catch {
    return null;
  }
}

export async function uploadToS3(
  key: string,
  body: Buffer | ArrayBuffer,
  contentType: string
): Promise<void> {
  await getS3Client().send(
    new PutObjectCommand({
      Bucket: getMediaEnv().S3_BUCKET_NAME,
      Key: key,
      Body: body instanceof Buffer ? body : new Uint8Array(body),
      ContentType: contentType
    })
  );
}
