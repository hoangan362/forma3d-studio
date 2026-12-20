import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import type { ProductViewAngle } from "@forma3d/shared";
import { CONFIG, ensureStorageDirs } from "../config.js";

export interface AnalyzedImage {
  normalizedPath: string;
  publicUrl: string;
  width: number;
  height: number;
  aspectRatio: number;
  dominantColors: string[];
}

export interface AnalyzedViewSet {
  primary: AnalyzedImage;
  paths: Partial<Record<ProductViewAngle, string>>;
  urls: Partial<Record<ProductViewAngle, string>>;
  viewCount: number;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

function colorDistance(
  a: [number, number, number],
  b: [number, number, number]
): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

export async function analyzeProductImage(
  input: string | Buffer,
  jobId: string
): Promise<AnalyzedImage> {
  ensureStorageDirs();
  const normalizedFilename = `${jobId}.png`;
  const normalizedPath = path.join(CONFIG.uploadsDir, normalizedFilename);

  // Always decode from an in-memory Buffer so libvips/sharp never holds an OS file lock on Windows.
  const inputBuffer = Buffer.isBuffer(input) ? input : fs.readFileSync(input);

  const normalizedBuffer = await sharp(inputBuffer)
    .rotate()
    .resize({
      width: 1024,
      height: 1024,
      fit: "inside",
      withoutEnlargement: true,
    })
    .png({ compressionLevel: 7 })
    .toBuffer({ resolveWithObject: true });

  fs.writeFileSync(normalizedPath, normalizedBuffer.data);
  const width = normalizedBuffer.info.width || 512;
  const height = normalizedBuffer.info.height || 512;
  const aspectRatio = Number((width / Math.max(1, height)).toFixed(3));

  const { data } = await sharp(normalizedBuffer.data)
    .resize(48, 48, { fit: "cover" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const buckets = new Map<
    string,
    { count: number; rSum: number; gSum: number; bSum: number }
  >();
  const allBuckets = new Map<
    string,
    { count: number; rSum: number; gSum: number; bSum: number }
  >();

  for (let i = 0; i < data.length; i += 3) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const qr = Math.floor(r / 24);
    const qg = Math.floor(g / 24);
    const qb = Math.floor(b / 24);
    const key = `${qr}-${qg}-${qb}`;

    const existingAll = allBuckets.get(key) || {
      count: 0,
      rSum: 0,
      gSum: 0,
      bSum: 0,
    };
    existingAll.count += 1;
    existingAll.rSum += r;
    existingAll.gSum += g;
    existingAll.bSum += b;
    allBuckets.set(key, existingAll);

    // Filter out near-white e-commerce studio backgrounds when extracting product accents
    const isNearWhite = r > 240 && g > 240 && b > 240;
    if (!isNearWhite) {
      const existing = buckets.get(key) || {
        count: 0,
        rSum: 0,
        gSum: 0,
        bSum: 0,
      };
      existing.count += 1;
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
      buckets.set(key, existing);
    }
  }

  const sourceMap = buckets.size >= 3 ? buckets : allBuckets;
  const sorted = [...sourceMap.values()].sort((a, b) => b.count - a.count);

  const pickedRgb: [number, number, number][] = [];
  for (const bucket of sorted) {
    const rgb: [number, number, number] = [
      bucket.rSum / bucket.count,
      bucket.gSum / bucket.count,
      bucket.bSum / bucket.count,
    ];
    if (pickedRgb.every((p) => colorDistance(p, rgb) > 36)) {
      pickedRgb.push(rgb);
    }
    if (pickedRgb.length >= 5) break;
  }

  const dominantColors = pickedRgb.map(([r, g, b]) => rgbToHex(r, g, b));
  while (dominantColors.length < 3) {
    const defaults = ["#2b303a", "#c88635", "#e5e7eb"];
    dominantColors.push(defaults[dominantColors.length % defaults.length]);
  }

  return {
    normalizedPath,
    publicUrl: `/assets/uploads/${normalizedFilename}`,
    width,
    height,
    aspectRatio,
    dominantColors,
  };
}

export async function analyzeProductImageSet(
  views: Partial<Record<ProductViewAngle, string | Buffer>>,
  jobId: string
): Promise<AnalyzedViewSet> {
  const frontInput = views.front;
  if (!frontInput) {
    throw new Error("Thiếu ảnh chính diện (front) của sản phẩm.");
  }

  const primary = await analyzeProductImage(frontInput, jobId);
  const paths: Partial<Record<ProductViewAngle, string>> = {
    front: primary.normalizedPath,
  };
  const urls: Partial<Record<ProductViewAngle, string>> = {
    front: primary.publicUrl,
  };

  for (const angle of ["back", "left", "right"] as const) {
    const raw = views[angle];
    if (!raw) continue;
    const filename = `${jobId}-${angle}.png`;
    const outPath = path.join(CONFIG.uploadsDir, filename);
    const inputBuffer = Buffer.isBuffer(raw) ? raw : fs.readFileSync(raw);
    const normalized = await sharp(inputBuffer)
      .rotate()
      .resize({
        width: 1024,
        height: 1024,
        fit: "inside",
        withoutEnlargement: true,
      })
      .png({ compressionLevel: 7 })
      .toBuffer();
    fs.writeFileSync(outPath, normalized);
    paths[angle] = outPath;
    urls[angle] = `/assets/uploads/${filename}`;
  }

  return {
    primary,
    paths,
    urls,
    viewCount: Object.keys(paths).length,
  };
}
