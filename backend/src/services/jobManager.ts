import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { v4 as uuidv4 } from "uuid";
import type {
  AgentName,
  AgentStepStatus,
  AgentTraceStep,
  External3DProvider,
  GenerationMode,
  JobRecord,
  ProductBlueprint,
} from "@forma3d/shared";
import { CONFIG, ensureStorageDirs } from "../config.js";
import { analyzeProductImage } from "./imageAnalyzer.js";
import { buildFallbackBlueprint } from "./fallbackBlueprint.js";
import {
  analyzeImageWithCodex,
  refineBlueprintWithCodex,
} from "../agents/codexRunner.js";
import {
  applyUserRefinementWithDsh,
  refineBlueprintWithDsh,
} from "../agents/dshRunner.js";
import { generateExternalGlb } from "../providers/imageTo3dProviders.js";

export type JobStreamEvent =
  | { type: "trace"; data: AgentTraceStep }
  | { type: "blueprint"; data: ProductBlueprint }
  | { type: "glb"; data: { glbUrl: string; provider: External3DProvider } }
  | { type: "done"; data: { job: JobRecord } }
  | { type: "error"; data: { message: string } };

export interface CreateJobInput {
  filePath: string;
  originalName: string;
  mode: GenerationMode;
  provider: External3DProvider;
  providerKey?: string;
  userPrompt?: string;
}

class JobManager {
  private readonly jobs = new Map<string, JobRecord>();
  private readonly emitters = new Map<string, EventEmitter>();

  getJob(jobId: string): JobRecord | undefined {
    return this.jobs.get(jobId);
  }

  subscribe(jobId: string, listener: (event: JobStreamEvent) => void): () => void {
    let emitter = this.emitters.get(jobId);
    if (!emitter) {
      emitter = new EventEmitter();
      this.emitters.set(jobId, emitter);
    }
    emitter.on("event", listener);
    return () => {
      emitter?.off("event", listener);
    };
  }

  private emit(jobId: string, event: JobStreamEvent): void {
    const emitter = this.emitters.get(jobId);
    if (emitter) {
      emitter.emit("event", event);
    }
  }

  private persistJob(job: JobRecord): void {
    try {
      ensureStorageDirs();
      fs.writeFileSync(
        path.join(CONFIG.jobsDir, `${job.id}.json`),
        JSON.stringify(job, null, 2),
        "utf8"
      );
    } catch {
      // Non-fatal persistence failure
    }
  }

  private pushTrace(
    job: JobRecord,
    step: Omit<AgentTraceStep, "id" | "timestamp">
  ): AgentTraceStep {
    const fullStep: AgentTraceStep = {
      id: `step-${uuidv4().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
      ...step,
    };
    job.trace.push(fullStep);
    job.updatedAt = fullStep.timestamp;
    this.emit(job.id, { type: "trace", data: fullStep });
    this.persistJob(job);
    return fullStep;
  }

  async createJob(input: CreateJobInput): Promise<JobRecord> {
    const jobId = uuidv4().slice(0, 12);
    const now = new Date().toISOString();

    // Preprocess image synchronously before returning so frontend has immediate imageUrl
    const sharpStart = Date.now();
    const analyzed = await analyzeProductImage(input.filePath, jobId);
    const sharpDuration = Date.now() - sharpStart;

    // Clean up raw multer temp file if different from normalized output
    if (input.filePath !== analyzed.normalizedPath && fs.existsSync(input.filePath)) {
      fs.rmSync(input.filePath, { force: true });
    }

    const job: JobRecord = {
      id: jobId,
      mode: input.mode,
      provider: input.provider,
      status: "running",
      imageUrl: analyzed.publicUrl,
      dominantColors: analyzed.dominantColors,
      aspectRatio: analyzed.aspectRatio,
      glbUrl: null,
      blueprint: null,
      trace: [],
      createdAt: now,
      updatedAt: now,
    };

    this.jobs.set(jobId, job);
    this.emitters.set(jobId, new EventEmitter());

    this.pushTrace(job, {
      agent: "sharp",
      title: "Tiền xử lý ảnh & Trích bảng màu",
      status: "done",
      detail: `Chuẩn hóa ${analyzed.width}×${analyzed.height}px (tỷ lệ ${analyzed.aspectRatio}:1), trích ${analyzed.dominantColors.length} màu chủ đạo (${analyzed.dominantColors.slice(0, 3).join(", ")}).`,
      durationMs: sharpDuration,
    });

    // Run async pipeline without blocking POST /api/jobs response
    void this.runPipeline(job, analyzed.normalizedPath, input);

    return job;
  }

  private async runPipeline(
    job: JobRecord,
    normalizedImagePath: string,
    input: CreateJobInput
  ): Promise<void> {
    try {
      if (input.mode === "fast-local") {
        const start = Date.now();
        const fallback = buildFallbackBlueprint({
          jobId: job.id,
          originalName: input.originalName,
          aspectRatio: job.aspectRatio,
          dominantColors: job.dominantColors,
          userPrompt: input.userPrompt,
        });
        job.blueprint = fallback;
        this.emit(job.id, { type: "blueprint", data: fallback });
        this.pushTrace(job, {
          agent: "system",
          title: "Dựng 3D tức thì cục bộ (Fast Local)",
          status: "done",
          detail: `Tạo ngay cấu trúc ${fallback.parts.length} bộ phận kèm mặt chiếu ảnh gốc và ${fallback.hotspots.length} điểm chú thích.`,
          durationMs: Date.now() - start,
        });
        job.status = "ready";
        job.updatedAt = new Date().toISOString();
        this.persistJob(job);
        this.emit(job.id, { type: "done", data: { job } });
        return;
      }

      // Stage 1: Codex Vision Analyst
      this.pushTrace(job, {
        agent: "codex",
        title: "Codex Vision đang phân tích ảnh sản phẩm",
        status: "running",
        detail:
          "Đọc hình ảnh trực tiếp qua codex.cmd exec -i để xác định hình khối, bộ phận, phối màu và điểm chú thích 3D...",
      });

      let currentBlueprint: ProductBlueprint;
      try {
        const codexRes = await analyzeImageWithCodex({
          jobId: job.id,
          imagePath: normalizedImagePath,
          aspectRatio: job.aspectRatio,
          dominantColors: job.dominantColors,
          userPrompt: input.userPrompt,
        });
        currentBlueprint = codexRes.blueprint;
        job.blueprint = currentBlueprint;
        this.emit(job.id, { type: "blueprint", data: currentBlueprint });
        this.pushTrace(job, {
          agent: "codex",
          title: "Codex Vision hoàn tất bản thiết kế 3D",
          status: "done",
          detail: codexRes.summary,
          durationMs: codexRes.durationMs,
        });
      } catch (err) {
        const fallback = buildFallbackBlueprint({
          jobId: job.id,
          originalName: input.originalName,
          aspectRatio: job.aspectRatio,
          dominantColors: job.dominantColors,
          userPrompt: input.userPrompt,
        });
        currentBlueprint = fallback;
        job.blueprint = fallback;
        this.emit(job.id, { type: "blueprint", data: fallback });
        this.pushTrace(job, {
          agent: "codex",
          title: "Codex chuyển sang chế độ dự phòng cục bộ",
          status: "fallback",
          detail: `${err instanceof Error ? err.message : String(err)} — Đã tự động dựng bản 3D từ phân tích ảnh cục bộ.`,
        });
      }

      // Stage 2: DeepSeek Harness 3D Architect & PBR Refinement
      this.pushTrace(job, {
        agent: "deepseek-harness",
        title: "DeepSeek Harness đang tinh chỉnh PBR & Tách lớp",
        status: "running",
        detail:
          "Kiểm tra va chạm vector Exploded View, tinh chỉnh chất liệu PBR và tối ưu nội dung chú thích tiếng Việt...",
      });

      try {
        const dshRes = await refineBlueprintWithDsh({
          blueprint: currentBlueprint,
          dominantColors: job.dominantColors,
          userPrompt: input.userPrompt,
        });
        currentBlueprint = dshRes.blueprint;
        job.blueprint = currentBlueprint;
        this.emit(job.id, { type: "blueprint", data: currentBlueprint });
        this.pushTrace(job, {
          agent: "deepseek-harness",
          title: "DeepSeek Harness hoàn tất tinh chỉnh 3D",
          status: "done",
          detail: dshRes.summary,
          durationMs: dshRes.durationMs,
        });
      } catch (err) {
        const shortMsg =
          err instanceof Error ? err.message.slice(0, 220) : String(err);
        this.pushTrace(job, {
          agent: "deepseek-harness",
          title: "DeepSeek Harness tạm không khả dụng (giữ bản Codex)",
          status: "fallback",
          detail: `${shortMsg}`,
        });
      }

      // Stage 3: Optional External Image-to-3D GLB Provider
      if (input.mode === "hybrid-glb" && input.provider !== "none") {
        this.pushTrace(job, {
          agent: "image-to-3d",
          title: `Đang sinh file .GLB qua ${input.provider.toUpperCase()}`,
          status: "running",
          detail: "Đang gửi ảnh và chờ dựng mesh 3D thật từ API bên ngoài...",
        });

        try {
          const glbRes = await generateExternalGlb({
            jobId: job.id,
            imagePath: normalizedImagePath,
            provider: input.provider,
            apiKeyOverride: input.providerKey,
            onProgress: (msg) => {
              this.pushTrace(job, {
                agent: "image-to-3d",
                title: `Tiến độ ${input.provider.toUpperCase()}`,
                status: "running",
                detail: msg,
              });
            },
          });
          job.glbUrl = glbRes.publicUrl;
          this.emit(job.id, {
            type: "glb",
            data: { glbUrl: glbRes.publicUrl, provider: input.provider },
          });
          this.pushTrace(job, {
            agent: "image-to-3d",
            title: `Đã tải xong file .GLB từ ${input.provider.toUpperCase()}`,
            status: "done",
            detail: `File sẵn sàng tại ${glbRes.publicUrl}`,
            durationMs: glbRes.durationMs,
          });
        } catch (err) {
          this.pushTrace(job, {
            agent: "image-to-3d",
            title: `Không thể tạo .GLB từ ${input.provider.toUpperCase()}`,
            status: "error",
            detail: `${err instanceof Error ? err.message : String(err)} — Tiếp tục hiển thị mô hình 3D tương tác AI.`,
          });
        }
      }

      job.status = "ready";
      job.updatedAt = new Date().toISOString();
      this.persistJob(job);
      this.emit(job.id, { type: "done", data: { job } });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      job.status = "error";
      job.error = message;
      job.updatedAt = new Date().toISOString();
      this.persistJob(job);
      this.emit(job.id, { type: "error", data: { message } });
    }
  }

  async refineJob(params: {
    jobId: string;
    blueprint: ProductBlueprint;
    instruction: string;
    preferredAgent?: "deepseek-harness" | "codex";
  }): Promise<{ blueprint: ProductBlueprint; traceStep: AgentTraceStep }> {
    const preferred = params.preferredAgent || "deepseek-harness";
    const job = this.jobs.get(params.jobId);

    const tryAgent = async (
      agent: "deepseek-harness" | "codex"
    ): Promise<{ blueprint: ProductBlueprint; durationMs: number; summary: string }> => {
      if (agent === "deepseek-harness") {
        return applyUserRefinementWithDsh({
          blueprint: params.blueprint,
          instruction: params.instruction,
        });
      }
      return refineBlueprintWithCodex({
        jobId: params.jobId,
        blueprint: params.blueprint,
        instruction: params.instruction,
      });
    };

    const primary: "deepseek-harness" | "codex" = preferred;
    const secondary: "deepseek-harness" | "codex" =
      preferred === "deepseek-harness" ? "codex" : "deepseek-harness";

    let usedAgent: AgentName = primary;
    let status: AgentStepStatus = "done";
    let result: { blueprint: ProductBlueprint; durationMs: number; summary: string };

    try {
      result = await tryAgent(primary);
    } catch (primaryErr) {
      usedAgent = secondary;
      status = "fallback";
      try {
        result = await tryAgent(secondary);
        result.summary = `${primary} tạm gián đoạn (${primaryErr instanceof Error ? primaryErr.message.slice(0, 100) : "lỗi"}) → ${result.summary}`;
      } catch (secondaryErr) {
        throw new Error(
          `Cả ${primary} và ${secondary} đều không thể tinh chỉnh lúc này: ${secondaryErr instanceof Error ? secondaryErr.message : String(secondaryErr)}`
        );
      }
    }

    const traceStep: AgentTraceStep = {
      id: `step-${uuidv4().slice(0, 8)}`,
      agent: usedAgent,
      title: `Tinh chỉnh AI (${usedAgent === "deepseek-harness" ? "DeepSeek Harness" : "Codex"})`,
      status,
      detail: result.summary,
      durationMs: result.durationMs,
      timestamp: new Date().toISOString(),
    };

    if (job) {
      job.blueprint = result.blueprint;
      job.trace.push(traceStep);
      job.updatedAt = traceStep.timestamp;
      this.persistJob(job);
    }

    return { blueprint: result.blueprint, traceStep };
  }
}

export const jobManager = new JobManager();
