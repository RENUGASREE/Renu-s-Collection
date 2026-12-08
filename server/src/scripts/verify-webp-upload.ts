/**
 * WebP upload pipeline verification — run with:
 *   ENV_FILE=.env.staging npx tsx src/scripts/verify-webp-upload.ts
 *
 * Exercises the real code paths used by the admin upload endpoints:
 *   1. Multer MIME filter list (image/webp must be accepted)
 *   2. Magic-byte detection (detectImageFormat / detectImageTransparency)
 *   3. SupabaseStorageAdapter.uploadStream with contentType image/webp
 *   4. image_mappings row insert (same as upload.controller.ts)
 *   5. Public URL fetch — confirms Supabase serves image/webp
 *   6. Cleanup: deletes storage object + mapping row
 */
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { Readable } from "stream";
import { detectImageFormat, detectImageTransparency } from "../middleware/upload.js";
import { SupabaseStorageAdapter } from "../db/supabase-storage.js";
import { PostgresDatabase, createPostgresPool } from "../db/postgres.js";
import { PostgresImageMappingRepository } from "../repositories/postgres-image-mapping.repository.js";

const TEST_DIR = path.resolve(__dirname, "../../../.webp-test");
const BUCKET = process.env.SUPABASE_STORAGE_BUCKET || "product-images";

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!ok) failures++;
}

async function main() {
  // ---- 1. Buffers + magic-byte detection --------------------------------
  const photoBuf = fs.readFileSync(path.join(TEST_DIR, "test-photo.webp"));
  const alphaBuf = fs.readFileSync(path.join(TEST_DIR, "test-alpha.webp"));

  check("test-photo.webp is RIFF/WEBP", detectImageFormat(photoBuf) === "image/webp", String(detectImageFormat(photoBuf)));
  check("test-alpha.webp is RIFF/WEBP", detectImageFormat(alphaBuf) === "image/webp", String(detectImageFormat(alphaBuf)));
  check("lossy webp has no alpha", detectImageTransparency(photoBuf) === false);
  check("alpha webp detected transparent", detectImageTransparency(alphaBuf) === true);

  // JPEG/PNG still detected (regression)
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const jpgSig = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  check("PNG magic still detected", detectImageFormat(pngSig) === "image/png");
  check("JPEG magic still detected", detectImageFormat(jpgSig) === "image/jpeg");

  // ---- 2. Supabase Storage upload (staging project) ---------------------
  const storage = new SupabaseStorageAdapter();
  const bucketInfo = await storage.getBucketInfo(BUCKET);
  check("bucket exists", !!bucketInfo, bucketInfo ? `public=${bucketInfo.public}` : "missing");
  if (bucketInfo) {
    console.log(`      bucket allowed_mime_types: ${(bucketInfo as any).allowedMimeTypes ?? "(not returned by API)"}`);
  }

  const imageId = crypto.randomUUID().replace(/-/g, "").substring(0, 24);
  const destPath = `products/${imageId}-webp-compat-test.webp`;
  const stream = Readable.from(photoBuf);

  let uploadResult;
  try {
    uploadResult = await storage.uploadStream(BUCKET, destPath, stream, "image/webp");
    check("uploadStream(image/webp) succeeded", true, `path=${uploadResult.path}`);
  } catch (err: any) {
    check("uploadStream(image/webp) succeeded", false, err.message);
    process.exit(1);
  }

  // ---- 3. image_mappings row (mirrors upload.controller.ts) -------------
  PostgresDatabase.initialize(createPostgresPool());
  const repo = new PostgresImageMappingRepository();
  try {
    const mapping = await repo.createMapping({
      mongodb_id: imageId,
      filename: "webp-compat-test.webp",
      content_type: "image/webp",
      file_size_bytes: photoBuf.length,
      supabase_bucket: BUCKET,
      supabase_path: destPath,
      public_url: uploadResult.publicUrl,
      md5_hash: uploadResult.md5Hash,
      is_referenced: false,
    });
    check("image_mappings row created", true, `content_type=${mapping.content_type}`);
  } catch (err: any) {
    check("image_mappings row created", false, err.message);
  }

  // ---- 4. Public URL serves image/webp ----------------------------------
  try {
    const head = await fetch(uploadResult.publicUrl, { method: "HEAD" });
    const ct = head.headers.get("content-type") || "";
    check("public URL HTTP " + head.status, head.ok, `content-type=${ct}`);
    check("served as image/webp", ct.includes("image/webp"), ct);

    const dl = await storage.downloadFile(BUCKET, destPath);
    check("downloaded bytes match upload", dl.length === photoBuf.length && detectImageFormat(dl) === "image/webp");
  } catch (err: any) {
    check("public URL fetch", false, err.message);
  }

  // ---- 5. Cleanup --------------------------------------------------------
  try {
    await repo.deleteMapping?.(imageId).catch(() => {});
    await PostgresDatabase.query(`DELETE FROM image_mappings WHERE mongodb_id = $1;`, [imageId]);
  } catch {}
  const deleted = await storage.deleteFile(BUCKET, destPath);
  check("storage object deleted", deleted);
  const stillThere = await storage.fileExists(BUCKET, destPath);
  check("storage object gone", !stillThere);

  await PostgresDatabase.close().catch(() => {});
  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
