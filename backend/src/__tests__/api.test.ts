import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import request from "supertest";
import sharp from "sharp";
import { ProductBlueprintSchema } from "@forma3d/shared";
import { createApp } from "../app.js";
import { CONFIG } from "../config.js";
import { buildFallbackBlueprint } from "../services/fallbackBlueprint.js";

const app = createApp();

describe("Forma3D Backend API", () => {
  it("GET /api/health returns environment diagnostics", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(typeof res.body.codexAvailable).toBe("boolean");
    expect(res.body.antigravityAvailable).toBe(true);
    expect(typeof res.body.antigravityEngine).toBe("string");
    expect(typeof res.body.defaultGlbProvider).toBe("string");
    expect(Array.isArray(res.body.configuredProviders)).toBe(true);
  });

  it("GET /api/samples returns 5 valid ProductBlueprint samples", async () => {
    const res = await request(app).get("/api/samples");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.samples)).toBe(true);
    expect(res.body.samples.length).toBe(5);
    for (const sample of res.body.samples) {
      expect(() => ProductBlueprintSchema.parse(sample)).not.toThrow();
    }
  });

  it("buildFallbackBlueprint always satisfies ProductBlueprintSchema", () => {
    const bp = buildFallbackBlueprint({
      jobId: "test-123",
      originalName: "sneaker-pro.png",
      aspectRatio: 1.25,
      dominantColors: ["#1f2937", "#e11d48", "#f59e0b"],
    });
    expect(() => ProductBlueprintSchema.parse(bp)).not.toThrow();
    expect(bp.parts.some((p) => p.textureRole === "heroFront")).toBe(true);
  });

  it("POST /api/jobs handles PNG upload in fast-local mode and produces a valid blueprint", async () => {
    const pngBuffer = await sharp({
      create: {
        width: 240,
        height: 300,
        channels: 4,
        background: { r: 210, g: 130, b: 60, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    const createRes = await request(app)
      .post("/api/jobs")
      .field("mode", "fast-local")
      .field("prompt", "Bình giữ nhiệt cao cấp")
      .attach("image", pngBuffer, {
        filename: "thermos-bottle.png",
        contentType: "image/png",
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.jobId).toBeTruthy();
    expect(createRes.body.imageUrl).toMatch(/^\/assets\/uploads\/.+\.png$/);

    // Wait briefly for async fast-local job completion
    await new Promise((resolve) => setTimeout(resolve, 150));

    const jobId = createRes.body.jobId as string;
    try {
      const jobRes = await request(app).get(`/api/jobs/${jobId}`);
      expect(jobRes.status).toBe(200);
      expect(jobRes.body.job.status).toBe("ready");
      expect(jobRes.body.job.dominantColors.length).toBeGreaterThanOrEqual(3);
      expect(
        jobRes.body.job.trace.some((t: { status: string }) => t.status === "running")
      ).toBe(false);
      expect(() =>
        ProductBlueprintSchema.parse(jobRes.body.job.blueprint)
      ).not.toThrow();

      const streamRes = await request(app).get(`/api/jobs/${jobId}/stream`);
      expect(streamRes.status).toBe(200);
      expect(streamRes.headers["content-type"]).toContain("text/event-stream");
      expect(streamRes.text).toContain("event: trace");
      expect(streamRes.text).toContain("event: blueprint");
      expect(streamRes.text).toContain("event: done");
    } finally {
      fs.rmSync(path.join(CONFIG.uploadsDir, `${jobId}.png`), { force: true });
      fs.rmSync(path.join(CONFIG.jobsDir, `${jobId}.json`), { force: true });
    }
  });

  it("POST /api/jobs handles WEBP upload without Windows EPERM file-lock errors", async () => {
    const webpBuffer = await sharp({
      create: {
        width: 320,
        height: 200,
        channels: 4,
        background: { r: 45, g: 20, b: 85, alpha: 1 },
      },
    })
      .webp()
      .toBuffer();

    const createRes = await request(app)
      .post("/api/jobs")
      .field("mode", "fast-local")
      .attach("image", webpBuffer, {
        filename: "keyboard-rgb.webp",
        contentType: "image/webp",
      });

    expect(createRes.status).toBe(201);
    const jobId = createRes.body.jobId as string;
    try {
      await new Promise((resolve) => setTimeout(resolve, 150));
      const jobRes = await request(app).get(`/api/jobs/${jobId}`);
      expect(jobRes.status).toBe(200);
      expect(jobRes.body.job.status).toBe("ready");
    } finally {
      fs.rmSync(path.join(CONFIG.uploadsDir, `${jobId}.png`), { force: true });
      fs.rmSync(path.join(CONFIG.jobsDir, `${jobId}.json`), { force: true });
    }
  });

  it("POST /api/jobs accepts Multi-View (front + back + left) uploads and tracks all normalized URLs", async () => {
    const mkImg = (r: number, g: number, b: number) =>
      sharp({
        create: { width: 200, height: 200, channels: 4, background: { r, g, b, alpha: 1 } },
      })
        .png()
        .toBuffer();

    const [frontBuf, backBuf, leftBuf] = await Promise.all([
      mkImg(30, 60, 120),
      mkImg(40, 80, 140),
      mkImg(50, 90, 150),
    ]);

    const createRes = await request(app)
      .post("/api/jobs")
      .field("mode", "fast-local")
      .attach("image", frontBuf, { filename: "front.png", contentType: "image/png" })
      .attach("back", backBuf, { filename: "back.png", contentType: "image/png" })
      .attach("left", leftBuf, { filename: "left.png", contentType: "image/png" });

    expect(createRes.status).toBe(201);
    const jobId = createRes.body.jobId as string;
    try {
      await new Promise((resolve) => setTimeout(resolve, 150));
      const jobRes = await request(app).get(`/api/jobs/${jobId}`);
      expect(jobRes.status).toBe(200);
      expect(jobRes.body.job.viewCount).toBe(3);
      expect(jobRes.body.job.imageUrls?.front).toBe(`/assets/uploads/${jobId}.png`);
      expect(jobRes.body.job.imageUrls?.back).toBe(`/assets/uploads/${jobId}-back.png`);
      expect(jobRes.body.job.imageUrls?.left).toBe(`/assets/uploads/${jobId}-left.png`);
    } finally {
      for (const f of [
        path.join(CONFIG.uploadsDir, `${jobId}.png`),
        path.join(CONFIG.uploadsDir, `${jobId}-back.png`),
        path.join(CONFIG.uploadsDir, `${jobId}-left.png`),
        path.join(CONFIG.jobsDir, `${jobId}.json`),
      ]) {
        fs.rmSync(f, { force: true });
      }
    }
  });

  it("POST /api/jobs/:id/refine supports instant Antigravity PBR & lighting refinement", async () => {
    const samplesRes = await request(app).get("/api/samples");
    const sample = samplesRes.body.samples[0];
    const refineRes = await request(app)
      .post("/api/jobs/sample-refine/refine")
      .send({
        instruction: "Đổi nắp sang màu vàng kim loại và chuyển ánh sáng tối",
        blueprint: sample,
        preferredAgent: "antigravity",
      });

    expect(refineRes.status).toBe(200);
    expect(refineRes.body.traceStep.agent).toBe("antigravity");
    expect(refineRes.body.blueprint.lightingPreset).toBe("luxury-dark");
    expect(() =>
      ProductBlueprintSchema.parse(refineRes.body.blueprint)
    ).not.toThrow();
  });

  it("returns 400 when image is missing and 404 for unknown job", async () => {
    const badRes = await request(app).post("/api/jobs").field("mode", "fast-local");
    expect(badRes.status).toBe(400);

    const missingRes = await request(app).get("/api/jobs/non-existent-id");
    expect(missingRes.status).toBe(404);
  });
});
