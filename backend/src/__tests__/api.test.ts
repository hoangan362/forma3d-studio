import { describe, expect, it } from "vitest";
import request from "supertest";
import sharp from "sharp";
import { ProductBlueprintSchema } from "@forma3d/shared";
import { createApp } from "../app.js";
import { buildFallbackBlueprint } from "../services/fallbackBlueprint.js";

const app = createApp();

describe("Forma3D Backend API", () => {
  it("GET /api/health returns environment diagnostics", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(typeof res.body.codexAvailable).toBe("boolean");
    expect(typeof res.body.dshAvailable).toBe("boolean");
    expect(Array.isArray(res.body.configuredProviders)).toBe(true);
  });

  it("GET /api/samples returns 3 valid ProductBlueprint samples", async () => {
    const res = await request(app).get("/api/samples");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.samples)).toBe(true);
    expect(res.body.samples.length).toBe(3);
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

    const jobRes = await request(app).get(`/api/jobs/${createRes.body.jobId}`);
    expect(jobRes.status).toBe(200);
    expect(jobRes.body.job.status).toBe("ready");
    expect(jobRes.body.job.dominantColors.length).toBeGreaterThanOrEqual(3);
    expect(() =>
      ProductBlueprintSchema.parse(jobRes.body.job.blueprint)
    ).not.toThrow();
  });

  it("returns 400 when image is missing and 404 for unknown job", async () => {
    const badRes = await request(app).post("/api/jobs").field("mode", "fast-local");
    expect(badRes.status).toBe(400);

    const missingRes = await request(app).get("/api/jobs/non-existent-id");
    expect(missingRes.status).toBe(404);
  });
});
