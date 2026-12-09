import "server-only";

import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  isContactRequestKey,
  isContentHistoryKey,
  isTripPdfKey,
  orphanedTripPdfDecision,
  tripPdfTextKey,
} from "@/lib/storage-keys";

const contentKey = "content/site-content.json";
const contactPrefix = "contact-requests/";
const historyPrefix = "content-history/";
const tripPdfPrefix = "trip-pdfs/";
let cachedClient: S3Client | null = null;

type StorageConfig = {
  accessKeyId: string;
  bucket: string;
  endpoint: string;
  forcePathStyle: boolean;
  region: string;
  secretAccessKey: string;
};

function firstValue(...values: Array<string | undefined>) {
  return values.find((value) => value?.trim())?.trim() ?? "";
}

function getStorageConfig(): StorageConfig | null {
  const bucket = firstValue(process.env.BUCKET_NAME, process.env.BUCKET);
  const endpoint = firstValue(
    process.env.BUCKET_ENDPOINT,
    process.env.ENDPOINT,
  );
  const accessKeyId = firstValue(
    process.env.BUCKET_ACCESS_KEY_ID,
    process.env.ACCESS_KEY_ID,
  );
  const secretAccessKey = firstValue(
    process.env.BUCKET_SECRET_ACCESS_KEY,
    process.env.SECRET_ACCESS_KEY,
  );
  const region =
    firstValue(process.env.BUCKET_REGION, process.env.REGION) || "auto";

  if (!bucket || !endpoint || !accessKeyId || !secretAccessKey) return null;

  return {
    bucket,
    endpoint,
    accessKeyId,
    secretAccessKey,
    region,
    forcePathStyle:
      firstValue(process.env.BUCKET_FORCE_PATH_STYLE).toLowerCase() === "true",
  };
}

function getClient() {
  const config = getStorageConfig();
  if (!config) return null;

  cachedClient ??= new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  return { client: cachedClient, config };
}

export function isRailwayStorageConfigured() {
  return Boolean(getStorageConfig());
}

export async function readSiteContentObject<T>(): Promise<{
  value: T;
  etag: string;
} | null> {
  const storage = getClient();
  if (!storage) return null;

  try {
    const result = await storage.client.send(
      new GetObjectCommand({
        Bucket: storage.config.bucket,
        Key: contentKey,
      }),
    );
    if (!result.Body || !result.ETag)
      throw new Error("Incomplete content response");
    return {
      value: JSON.parse(await result.Body.transformToString("utf-8")) as T,
      etag: result.ETag,
    };
  } catch (error) {
    if (
      error instanceof NoSuchKey ||
      (typeof error === "object" &&
        error !== null &&
        "name" in error &&
        (error.name === "NoSuchKey" || error.name === "NotFound"))
    ) {
      return null;
    }
    throw error;
  }
}

export async function writeSiteContentObject(
  value: unknown,
  etag: string | null,
  previous?: unknown,
) {
  const storage = getClient();
  if (!storage) throw new Error("Railway Storage Bucket is unavailable");

  // Independent immutable snapshots survive overwrites and do not require bucket versioning.
  if (previous)
    await storage.client.send(
      new PutObjectCommand({
        Bucket: storage.config.bucket,
        Key: `content-history/${Date.now()}-${crypto.randomUUID()}.json`,
        Body: JSON.stringify(previous),
        ContentType: "application/json",
        CacheControl: "no-store",
        IfNoneMatch: "*",
      }),
    );

  await storage.client.send(
    new PutObjectCommand({
      Bucket: storage.config.bucket,
      Key: contentKey,
      Body: JSON.stringify(value),
      ContentType: "application/json; charset=utf-8",
      CacheControl: "no-store",
      ...(etag ? { IfMatch: etag } : { IfNoneMatch: "*" }),
    }),
  );
}

// 每筆聯絡單各存成一個物件，避免多位客人同時送出時互相覆蓋。
// 檔名前綴使用毫秒時間戳，字典排序即等於時間排序。
export async function writeContactRequestObject(id: string, value: unknown, submittedAt = Date.now(), createOnly = false) {
  const storage = getClient();
  if (!storage) throw new Error("Railway Storage Bucket is unavailable");

  const key = `${contactPrefix}${submittedAt}-${id}.json`;
  try {
  await storage.client.send(
    new PutObjectCommand({
      Bucket: storage.config.bucket,
      Key: key,
      Body: JSON.stringify(value),
      ContentType: "application/json; charset=utf-8",
      CacheControl: "no-store",
      ...(createOnly ? { IfNoneMatch: "*" } : {}),
    }),
  );
  } catch (error) {
    if (!createOnly || (error as { name?: string }).name !== "PreconditionFailed") throw error;
    // Atomic create already succeeded on an earlier retry. Never overwrite its delivery state.
  }
  return key;
}

export async function readContactForNotification(key: string) {
  if (!isContactRequestKey(key)) throw new Error("Invalid contact key");
  const storage = getClient();
  if (!storage) throw new Error("Storage unavailable");
  const result = await storage.client.send(
    new GetObjectCommand({ Bucket: storage.config.bucket, Key: key }),
  );
  if (!result.Body || !result.ETag)
    throw new Error("Incomplete contact response");
  return {
    value: JSON.parse(
      await result.Body.transformToString(),
    ) as import("./contact-fields").ContactRequest,
    etag: result.ETag,
  };
}

export async function updateContactNotification(
  key: string,
  value: unknown,
  etag: string,
) {
  if (!isContactRequestKey(key)) throw new Error("Invalid contact key");
  const storage = getClient();
  if (!storage) throw new Error("Storage unavailable");
  const result = await storage.client.send(
    new PutObjectCommand({
      Bucket: storage.config.bucket,
      Key: key,
      Body: JSON.stringify(value),
      ContentType: "application/json",
      CacheControl: "no-store",
      IfMatch: etag,
    }),
  );
  if (!result.ETag) throw new Error("Missing contact version");
  return result.ETag;
}

export async function deleteContactRequestObject(key: string) {
  if (!isContactRequestKey(key)) throw new Error("Invalid contact request key");

  const storage = getClient();
  if (!storage) throw new Error("Railway Storage Bucket is unavailable");

  await storage.client.send(
    new DeleteObjectCommand({
      Bucket: storage.config.bucket,
      Key: key,
    }),
  );
}

export type StoredContactRequestObject = {
  key: string;
  value: unknown;
};

// 回傳未經驗證的原始物件，由 lib/contact-requests.ts 負責正規化。
export async function listContactRequestObjects(
  limit: number,
): Promise<StoredContactRequestObject[] | null> {
  const storage = getClient();
  if (!storage) return null;

  const keys: string[] = [];
  let continuationToken: string | undefined;
  do {
    const page = await storage.client.send(
      new ListObjectsV2Command({
        Bucket: storage.config.bucket,
        Prefix: contactPrefix,
        ContinuationToken: continuationToken,
      }),
    );
    for (const object of page.Contents ?? []) {
      if (isContactRequestKey(object.Key)) keys.push(object.Key);
    }
    continuationToken = page.IsTruncated
      ? page.NextContinuationToken
      : undefined;
  } while (continuationToken);

  const newestFirst = keys.sort().reverse().slice(0, limit);
  const loaded: Array<StoredContactRequestObject | null> = [];
  for (let offset = 0; offset < newestFirst.length; offset += 10) {
    loaded.push(
      ...(await Promise.all(
        newestFirst.slice(offset, offset + 10).map(async (key) => {
          try {
            const result = await storage.client.send(
              new GetObjectCommand({
                Bucket: storage.config.bucket,
                Key: key,
              }),
            );
            if (!result.Body) return null;
            const raw = await result.Body.transformToString("utf-8");
            return { key, value: JSON.parse(raw) as unknown };
          } catch {
            return null;
          }
        }),
      )),
    );
  }

  return loaded.filter(
    (item): item is StoredContactRequestObject => item !== null,
  );
}

export async function uploadTripPdf(
  bytes: Uint8Array,
  filename: string,
  uploadedBy: string,
) {
  const storage = getClient();
  if (!storage) throw new Error("Railway Storage Bucket is unavailable");

  const key = `${tripPdfPrefix}${Date.now()}-${crypto.randomUUID()}.pdf`;
  await storage.client.send(
    new PutObjectCommand({
      Bucket: storage.config.bucket,
      Key: key,
      Body: bytes,
      ContentType: "application/pdf",
      ContentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(filename)}`,
      Metadata: {
        filename: encodeURIComponent(filename.slice(0, 240)),
        uploadedby: encodeURIComponent(uploadedBy.slice(0, 240)),
      },
    }),
  );

  return key;
}

/** 已上傳 PDF 的原始檔名與大小（上傳時記在物件的 metadata）。找不到回傳 null。 */
export async function readTripPdfInfo(key: string): Promise<{ filename: string; size: number } | null> {
  const storage = getClient();
  if (!storage || !isTripPdfKey(key)) return null;
  try {
    const result = await storage.client.send(new HeadObjectCommand({ Bucket: storage.config.bucket, Key: key }));
    let filename = "";
    try {
      filename = decodeURIComponent(result.Metadata?.filename ?? "");
    } catch {
      filename = "";
    }
    return { filename, size: result.ContentLength ?? 0 };
  } catch (error) {
    const errorName = (error as { name?: string } | null)?.name;
    if (error instanceof NoSuchKey || errorName === "NoSuchKey" || errorName === "NotFound") return null;
    throw error;
  }
}

export type TripPdfCleanupResult = {
  deleted: number;
  protectedRecent: number;
};

// 已從發布內容移除的 PDF 可立即刪除；其他從未發布的上傳檔保留 24 小時，
// 避免另一位管理員剛上傳、尚未按下儲存時被誤判為孤兒檔案。
export async function cleanupOrphanedTripPdfs({
  referencedKeys,
  immediatelyRemoveKeys = new Set<string>(),
  now = Date.now(),
}: {
  referencedKeys: ReadonlySet<string>;
  immediatelyRemoveKeys?: ReadonlySet<string>;
  now?: number;
}): Promise<TripPdfCleanupResult> {
  const storage = getClient();
  if (!storage) throw new Error("Railway Storage Bucket is unavailable");

  const deleteKeys: string[] = [];
  let protectedRecent = 0;
  let continuationToken: string | undefined;

  do {
    const page = await storage.client.send(
      new ListObjectsV2Command({
        Bucket: storage.config.bucket,
        Prefix: tripPdfPrefix,
        ContinuationToken: continuationToken,
      }),
    );

    for (const object of page.Contents ?? []) {
      const decision = orphanedTripPdfDecision({
        key: object.Key,
        lastModified: object.LastModified,
        referencedKeys,
        immediatelyRemoveKeys,
        now,
      });
      if (decision === "delete") deleteKeys.push(object.Key!);
      if (decision === "protect-recent") protectedRecent += 1;
    }

    continuationToken = page.IsTruncated
      ? page.NextContinuationToken
      : undefined;
  } while (continuationToken);

  for (let index = 0; index < deleteKeys.length; index += 1000) {
    const keys = deleteKeys.slice(index, index + 1000);
    const result = await storage.client.send(
      new DeleteObjectsCommand({
        Bucket: storage.config.bucket,
        Delete: {
          Objects: keys.map((Key) => ({ Key })),
          Quiet: true,
        },
      }),
    );
    if (result.Errors?.length) {
      throw new Error(`Unable to delete ${result.Errors.length} orphan PDFs`);
    }
  }

  return { deleted: deleteKeys.length, protectedRecent };
}

export async function createTripPdfUrl(key: string) {
  const storage = getClient();
  if (!storage) return null;

  try {
    return await getSignedUrl(
      storage.client,
      new GetObjectCommand({
        Bucket: storage.config.bucket,
        Key: key,
        ResponseContentType: "application/pdf",
        ResponseContentDisposition: "inline",
      }),
      { expiresIn: 5 * 60 },
    );
  } catch {
    return null;
  }
}

function isMissingObject(error: unknown) {
  const name = (error as { name?: string } | null)?.name;
  return error instanceof NoSuchKey || name === "NoSuchKey" || name === "NotFound";
}

export async function readTripPdfObject(key: string): Promise<Uint8Array | null> {
  if (!isTripPdfKey(key)) throw new Error("Invalid trip PDF key");
  const storage = getClient();
  if (!storage) throw new Error("Storage unavailable");
  try {
    const result = await storage.client.send(new GetObjectCommand({ Bucket: storage.config.bucket, Key: key }));
    return (await result.Body?.transformToByteArray()) ?? null;
  } catch (error) {
    if (isMissingObject(error)) return null;
    throw error;
  }
}

// 從行程 PDF 自動擷取的內容。回傳未經驗證的原始物件，找不到時回傳 null。
export async function readTripPdfTextObject(pdfKey: string): Promise<unknown | null> {
  const storage = getClient();
  if (!storage) throw new Error("Storage unavailable");
  try {
    const result = await storage.client.send(
      new GetObjectCommand({ Bucket: storage.config.bucket, Key: tripPdfTextKey(pdfKey) }),
    );
    if (!result.Body) return null;
    return JSON.parse(await result.Body.transformToString("utf-8")) as unknown;
  } catch (error) {
    if (isMissingObject(error)) return null;
    throw error;
  }
}

export async function writeTripPdfTextObject(pdfKey: string, value: unknown) {
  const storage = getClient();
  if (!storage) throw new Error("Storage unavailable");
  await storage.client.send(
    new PutObjectCommand({
      Bucket: storage.config.bucket,
      Key: tripPdfTextKey(pdfKey),
      Body: JSON.stringify(value),
      ContentType: "application/json; charset=utf-8",
      CacheControl: "no-store",
    }),
  );
}

// 每日行程自動查到的座標與車程（lib/trip-route-geo.ts）。key 是行程內容的雜湊，內容變了就是新檔。
const tripRouteKey = (hash: string) => `trip-route/${hash.replace(/[^a-f0-9]/g, "")}.json`;

export async function readTripRouteObject(hash: string): Promise<unknown | null> {
  const storage = getClient();
  if (!storage) throw new Error("Storage unavailable");
  try {
    const result = await storage.client.send(new GetObjectCommand({ Bucket: storage.config.bucket, Key: tripRouteKey(hash) }));
    if (!result.Body) return null;
    return JSON.parse(await result.Body.transformToString("utf-8")) as unknown;
  } catch (error) {
    if (isMissingObject(error)) return null;
    throw error;
  }
}

export async function writeTripRouteObject(hash: string, value: unknown) {
  const storage = getClient();
  if (!storage) throw new Error("Storage unavailable");
  await storage.client.send(
    new PutObjectCommand({
      Bucket: storage.config.bucket,
      Key: tripRouteKey(hash),
      Body: JSON.stringify(value),
      ContentType: "application/json; charset=utf-8",
      CacheControl: "no-store",
    }),
  );
}

export async function uploadHeroImage(bytes: Uint8Array) {
  const storage = getClient();
  if (!storage) throw new Error("Storage unavailable");
  const key = `hero-images/${crypto.randomUUID()}.webp`;
  await storage.client.send(new PutObjectCommand({ Bucket: storage.config.bucket, Key: key, Body: bytes, ContentType: "image/webp" }));
  return key;
}

export async function readHeroImage(key: string) {
  if (!/^hero-images\/[0-9a-f-]{36}\.webp$/.test(key)) return null;
  const storage = getClient();
  if (!storage) throw new Error("Storage unavailable");
  const result = await storage.client.send(new GetObjectCommand({ Bucket: storage.config.bucket, Key: key }));
  return result.Body?.transformToByteArray();
}

// 每次儲存前，系統都會把「儲存前的內容」另存成一個不可變更的快照。
// 檔名前綴是毫秒時間戳，字典排序即等於時間排序。回傳最新的 limit 個。
export async function listContentHistoryKeys(limit: number): Promise<string[] | null> {
  const storage = getClient();
  if (!storage) return null;

  const keys: string[] = [];
  let continuationToken: string | undefined;
  do {
    const page = await storage.client.send(
      new ListObjectsV2Command({
        Bucket: storage.config.bucket,
        Prefix: historyPrefix,
        ContinuationToken: continuationToken,
      }),
    );
    for (const object of page.Contents ?? []) {
      if (isContentHistoryKey(object.Key)) keys.push(object.Key);
    }
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);

  return keys.sort().reverse().slice(0, limit);
}

// 回傳未經驗證的原始快照，呼叫端要自行正規化。找不到時回傳 null。
export async function readContentHistoryObject(key: string): Promise<unknown | null> {
  if (!isContentHistoryKey(key)) return null;
  const storage = getClient();
  if (!storage) throw new Error("Storage unavailable");
  try {
    const result = await storage.client.send(
      new GetObjectCommand({ Bucket: storage.config.bucket, Key: key }),
    );
    if (!result.Body) return null;
    return JSON.parse(await result.Body.transformToString("utf-8")) as unknown;
  } catch (error) {
    const name = (error as { name?: string } | null)?.name;
    if (error instanceof NoSuchKey || name === "NoSuchKey" || name === "NotFound") return null;
    throw error;
  }
}

// 業務自己改的密碼（雜湊後的記錄），一個帳號一個物件。找不到代表沒改過。
const studioPasswordKeyPattern = /^studio-passwords\/[0-9a-f]{64}\.json$/;

export async function readStudioPasswordObject(key: string): Promise<unknown | null> {
  if (!studioPasswordKeyPattern.test(key)) throw new Error("Invalid password key");
  const storage = getClient();
  if (!storage) throw new Error("Storage unavailable");
  try {
    const result = await storage.client.send(
      new GetObjectCommand({ Bucket: storage.config.bucket, Key: key }),
    );
    if (!result.Body) return null;
    return JSON.parse(await result.Body.transformToString("utf-8")) as unknown;
  } catch (error) {
    const name = (error as { name?: string } | null)?.name;
    if (error instanceof NoSuchKey || name === "NoSuchKey" || name === "NotFound") return null;
    throw error;
  }
}

export async function writeStudioPasswordObject(key: string, value: unknown) {
  if (!studioPasswordKeyPattern.test(key)) throw new Error("Invalid password key");
  const storage = getClient();
  if (!storage) throw new Error("Storage unavailable");
  await storage.client.send(
    new PutObjectCommand({
      Bucket: storage.config.bucket,
      Key: key,
      Body: JSON.stringify(value),
      ContentType: "application/json",
      CacheControl: "no-store",
    }),
  );
}

// 業務系統的同步結果與人工指定的對應（團期、行程 PDF）。和發布內容分開存，同步不會動到業務編輯的行程。
const tourFeedKeys = {
  snapshot: "tour-feed/snapshot.json",
  links: "tour-feed/links.json",
  pdfState: "drive-pdf/state.json",
  pdfLinks: "drive-pdf/links.json",
  pdfFiles: "drive-pdf/files.json",
} as const;

export async function readTourFeedObject(name: keyof typeof tourFeedKeys): Promise<unknown | null> {
  const storage = getClient();
  if (!storage) return null;
  try {
    const result = await storage.client.send(
      new GetObjectCommand({ Bucket: storage.config.bucket, Key: tourFeedKeys[name] }),
    );
    if (!result.Body) return null;
    return JSON.parse(await result.Body.transformToString("utf-8")) as unknown;
  } catch (error) {
    const errorName = (error as { name?: string } | null)?.name;
    if (error instanceof NoSuchKey || errorName === "NoSuchKey" || errorName === "NotFound") return null;
    throw error;
  }
}

export async function writeTourFeedObject(name: keyof typeof tourFeedKeys, value: unknown) {
  const storage = getClient();
  if (!storage) throw new Error("Storage unavailable");
  await storage.client.send(
    new PutObjectCommand({
      Bucket: storage.config.bucket,
      Key: tourFeedKeys[name],
      Body: JSON.stringify(value),
      ContentType: "application/json; charset=utf-8",
      CacheControl: "no-store",
    }),
  );
}

// ---------- 詢問來源統計（lib/inquiry-events.ts） ----------
// 每次點擊一個空物件，資訊都在檔名裡；檔名以日期開頭，列表時從起始日期開始讀就好。

export async function writeInquiryEventObject(key: string) {
  const storage = getClient();
  if (!storage) return false;
  await storage.client.send(
    new PutObjectCommand({
      Bucket: storage.config.bucket,
      Key: key,
      Body: "",
      ContentType: "text/plain",
      CacheControl: "no-store",
    }),
  );
  return true;
}

/** 列出某天以後的事件檔名。上限避免異常大量時拖垮後台。 */
export async function listInquiryEventKeys(sinceDate: string, limit = 50_000): Promise<string[] | null> {
  const storage = getClient();
  if (!storage) return null;
  const keys: string[] = [];
  let continuationToken: string | undefined;
  do {
    const page = await storage.client.send(
      new ListObjectsV2Command({
        Bucket: storage.config.bucket,
        Prefix: "inquiry-events/",
        StartAfter: continuationToken ? undefined : `inquiry-events/${sinceDate}`,
        ContinuationToken: continuationToken,
      }),
    );
    for (const object of page.Contents ?? []) if (object.Key) keys.push(object.Key);
    continuationToken = page.IsTruncated && keys.length < limit ? page.NextContinuationToken : undefined;
  } while (continuationToken);
  return keys;
}
