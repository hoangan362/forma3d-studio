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
import { CONFIG, detectEnvironmentHealth, ensureStorageDirs, getDefaultGlbProvider } from "../config.js";
import { jobManager, type JobStreamEvent } from "../services/jobManager.js";

ensureStorageDirs();

const upload = multer({
  storage: multer.memoryStorage(),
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
  .enum(["auto", "hybrid-instant", "hybrid-glb", "fast-local"])
  .default("auto");

const ProviderSchema = z
  .enum(["none", "fal", "tripo", "meshy"])
  .default("none");

const RefineBodySchema = z.object({
  instruction: z.string().min(2).max(1000),
  blueprint: ProductBlueprintSchema,
  preferredAgent: z.enum(["codex", "antigravity"]).optional(),
});

export const jobsRouter = Router();

jobsRouter.get("/health", (_req: Request, res: Response) => {
  res.json(detectEnvironmentHealth());
});

jobsRouter.get("/samples", (_req: Request, res: Response) => {
  res.json({ samples: SAMPLE_PRODUCTS });
});

const uploadViews = upload.fields([
  { name: "image", maxCount: 1 },
  { name: "front", maxCount: 1 },
  { name: "back", maxCount: 1 },
  { name: "left", maxCount: 1 },
  { name: "right", maxCount: 1 },
]);

jobsRouter.post(
  "/jobs",
  uploadViews,
  async (req: Request, res: Response) => {
    try {
      const files = (req.files || {}) as Record<string, Express.Multer.File[]>;
      const frontFile = files.front?.[0] ?? files.image?.[0];
      if (!frontFile) {
        res.status(400).json({ error: "Vui lòng tải lên ít nhất 1 ảnh chính diện sản phẩm." });
        return;
      }

      const extraViews: Partial<Record<"back" | "left" | "right", Buffer>> = {};
      if (files.back?.[0]) extraViews.back = files.back[0].buffer;
      if (files.left?.[0]) extraViews.left = files.left[0].buffer;
      if (files.right?.[0]) extraViews.right = files.right[0].buffer;

      const requestedMode: GenerationMode = ModeSchema.parse(req.body?.mode);
      const requestedProvider: External3DProvider = ProviderSchema.parse(
        req.body?.provider
      );
      const effectiveProvider: External3DProvider =
        requestedProvider !== "none"
          ? requestedProvider
          : requestedMode === "auto" || requestedMode === "hybrid-glb"
            ? getDefaultGlbProvider()
            : "none";
      const mode: GenerationMode =
        requestedMode === "auto"
          ? effectiveProvider !== "none"
            ? "hybrid-glb"
            : "hybrid-instant"
          : requestedMode;
      const userPrompt =
        typeof req.body?.prompt === "string" ? req.body.prompt.trim() : undefined;
      const providerKeyHeader = req.header("x-provider-key")?.trim();

      const job = await jobManager.createJob({
        fileBuffer: frontFile.buffer,
        extraViews,
        originalName: path.basename(frontFile.originalname || "product.png"),
        mode,
        provider: effectiveProvider,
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

  const heartbeat = setInterval(() => {
    if (!res.writableEnded) {
      res.write(": keepalive\n\n");
    }
  }, 15000);

  const cleanup = () => {
    clearInterval(heartbeat);
    unsubscribe();
  };

  const unsubscribe = jobManager.subscribe(id, (event) => {
    sendEvent(event);
    if (event.type === "done" || event.type === "error") {
      cleanup();
      res.end();
    }
  });

  req.on("close", () => {
    cleanup();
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
