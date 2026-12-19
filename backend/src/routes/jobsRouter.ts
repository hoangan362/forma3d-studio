import path from "node:path";
import { Router, type Request, type Response } from "express";
import multer from "multer";
import { z } from "zod";
import {
  ProductBlueprintSchema,
  SAMPLE_PRODUCTS,
  type External3DProvider,
  type GenerationMode,
} from "@forma3d/shared";
import { CONFIG, detectEnvironmentHealth, ensureStorageDirs } from "../config.js";
import { jobManager, type JobStreamEvent } from "../services/jobManager.js";

ensureStorageDirs();

const upload = multer({
  dest: CONFIG.uploadsDir,
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB
  },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      "image/png",
      "image/jpeg",
      "image/jpg",
      "image/webp",
      "image/avif",
    ];
    if (allowed.includes(file.mimetype.toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error("Chỉ hỗ trợ định dạng ảnh PNG, JPG, WEBP hoặc AVIF."));
    }
  },
});

const ModeSchema = z
  .enum(["hybrid-instant", "hybrid-glb", "fast-local"])
  .default("hybrid-instant");

const ProviderSchema = z
  .enum(["none", "fal", "tripo", "meshy"])
  .default("none");

const RefineBodySchema = z.object({
  instruction: z.string().min(2).max(1000),
  blueprint: ProductBlueprintSchema,
  preferredAgent: z.enum(["deepseek-harness", "codex"]).optional(),
});

export const jobsRouter = Router();

jobsRouter.get("/health", (_req: Request, res: Response) => {
  res.json(detectEnvironmentHealth());
});

jobsRouter.get("/samples", (_req: Request, res: Response) => {
  res.json({ samples: SAMPLE_PRODUCTS });
});

jobsRouter.post(
  "/jobs",
  upload.single("image"),
  async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: "Vui lòng tải lên 1 hình ảnh sản phẩm." });
        return;
      }

      const mode: GenerationMode = ModeSchema.parse(req.body?.mode);
      const provider: External3DProvider = ProviderSchema.parse(
        req.body?.provider
      );
      const userPrompt =
        typeof req.body?.prompt === "string" ? req.body.prompt.trim() : undefined;
      const providerKeyHeader = req.header("x-provider-key")?.trim();

      const job = await jobManager.createJob({
        filePath: req.file.path,
        originalName: path.basename(req.file.originalname || "product.png"),
        mode,
        provider,
        providerKey: providerKeyHeader,
        userPrompt,
      });

      res.status(201).json({
        jobId: job.id,
        imageUrl: job.imageUrl,
        job,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Không thể tạo job xử lý ảnh.",
      });
    }
  }
);

jobsRouter.get("/jobs/:id", (req: Request, res: Response) => {
  const id = String(req.params.id);
  const job = jobManager.getJob(id);
  if (!job) {
    res.status(404).json({ error: "Không tìm thấy phiên xử lý." });
    return;
  }
  res.json({ job });
});

jobsRouter.get("/jobs/:id/stream", (req: Request, res: Response) => {
  const id = String(req.params.id);
  const job = jobManager.getJob(id);
  if (!job) {
    res.status(404).json({ error: "Không tìm thấy phiên xử lý." });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const sendEvent = (event: JobStreamEvent) => {
    res.write(`event: ${event.type}\n`);
    res.write(`data: ${JSON.stringify(event.data)}\n\n`);
  };

  // Replay existing state so clients connecting after fast steps never miss data
  for (const step of job.trace) {
    sendEvent({ type: "trace", data: step });
  }
  if (job.blueprint) {
    sendEvent({ type: "blueprint", data: job.blueprint });
  }
  if (job.glbUrl) {
    sendEvent({
      type: "glb",
      data: { glbUrl: job.glbUrl, provider: job.provider },
    });
  }
  if (job.status === "ready") {
    sendEvent({ type: "done", data: { job } });
    res.end();
    return;
  }
  if (job.status === "error") {
    sendEvent({ type: "error", data: { message: job.error || "Unknown error" } });
    res.end();
    return;
  }

  const unsubscribe = jobManager.subscribe(id, (event) => {
    sendEvent(event);
    if (event.type === "done" || event.type === "error") {
      unsubscribe();
      res.end();
    }
  });

  req.on("close", () => {
    unsubscribe();
  });
});

jobsRouter.post("/jobs/:id/refine", async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const parsed = RefineBodySchema.parse(req.body);
    const result = await jobManager.refineJob({
      jobId: id,
      blueprint: parsed.blueprint,
      instruction: parsed.instruction,
      preferredAgent: parsed.preferredAgent,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : "Không thể tinh chỉnh mô hình 3D lúc này.",
    });
  }
});
