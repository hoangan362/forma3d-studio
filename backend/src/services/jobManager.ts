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
  ProductViewAngle,
} from "@forma3d/shared";
import { CONFIG, ensureStorageDirs } from "../config.js";
import { analyzeProductImageSet } from "./imageAnalyzer.js";
import { buildFallbackBlueprint } from "./fallbackBlueprint.js";
import {
  analyzeImageWithCodex,
  refineBlueprintWithCodex,
} from "../agents/codexRunner.js";
import {
  refineBlueprintWithAntigravity,
  tryApplyQuickRefinementWithAntigravity,
} from "../agents/antigravityArchitect.js";
import { generateExternalGlb } from "../providers/imageTo3dProviders.js";

export type JobStreamEvent =
  | { type: "trace"; data: AgentTraceStep }
  | { type: "blueprint"; data: ProductBlueprint }
  | { type: "glb"; data: { glbUrl: string; provider: External3DProvider } }
  | { type: "done"; data: { job: JobRecord } }
  | { type: "error"; data: { message: string } };

export interface CreateJobInput {
  fileBuffer?: Buffer;
  filePath?: string;
  extraViews?: Partial<Record<"back" | "left" | "right", Buffer>>;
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
    const inMemory = this.jobs.get(jobId);
    if (inMemory) return inMemory;
    if (!/^[a-zA-Z0-9_-]+$/.test(jobId)) return undefined;
    const diskPath = path.join(CONFIG.jobsDir, `${jobId}.json`);
    if (!fs.existsSync(diskPath)) return undefined;
    try {
      const parsed = JSON.parse(fs.readFileSync(diskPath, "utf8")) as JobRecord;
      this.jobs.set(jobId, parsed);
      return parsed;
    } catch {
      return undefined;
    }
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

  private updateTrace(
    job: JobRecord,
    stepId: string,
    patch: Partial<Omit<AgentTraceStep, "id">>
  ): AgentTraceStep {
    const idx = job.trace.findIndex((s) => s.id === stepId);
    const now = new Date().toISOString();
    if (idx === -1) {
      return this.pushTrace(job, {
        agent: patch.agent || "system",
        title: patch.title || "Cập nhật tiến trình",
        status: patch.status || "done",
        detail: patch.detail || "",
        durationMs: patch.durationMs,
      });
    }
    const existing = job.trace[idx];
    const computedDuration =
      patch.durationMs ??
      (patch.status && patch.status !== "running"
        ? Math.max(0, Date.now() - Date.parse(existing.timestamp))
        : existing.durationMs);

    const updated: AgentTraceStep = {
      ...existing,
      ...patch,
      id: existing.id,
      durationMs: computedDuration,
    };
    job.trace[idx] = updated;
    job.updatedAt = now;
    this.emit(job.id, { type: "trace", data: updated });
    this.persistJob(job);
    return updated;
  }

  async createJob(input: CreateJobInput): Promise<JobRecord> {
    const jobId = uuidv4().slice(0, 12);
    const now = new Date().toISOString();

    // Preprocess image(s) synchronously before returning so frontend has immediate imageUrl
    const sharpStart = Date.now();
    const sourceInput = input.fileBuffer ?? input.filePath;
    if (!sourceInput) {
      throw new Error("Thiếu dữ liệu ảnh đầu vào.");
    }
    const viewSet = await analyzeProductImageSet(
      {
        front: sourceInput,
        ...input.extraViews,
      },
      jobId
    );
    const analyzed = viewSet.primary;
    const sharpDuration = Date.now() - sharpStart;

    // Clean up raw temp file if a disk path was used (never fail the job on Windows file locks)
    if (
      input.filePath &&
      input.filePath !== analyzed.normalizedPath &&
      fs.existsSync(input.filePath)
    ) {
      try {
        fs.rmSync(input.filePath, { force: true });
      } catch {
        // Non-fatal Windows temp cleanup
      }
    }

    const job: JobRecord = {
      id: jobId,
      mode: input.mode,
      provider: input.provider,
      status: "running",
      imageUrl: analyzed.publicUrl,
      imageUrls: viewSet.urls,
      viewCount: viewSet.viewCount,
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
      title:
        viewSet.viewCount > 1
          ? `Tiền xử lý ${viewSet.viewCount} góc ảnh & Trích bảng màu`
          : "Tiền xử lý ảnh & Trích bảng màu",
      status: "done",
      detail: `Chuẩn hóa ${analyzed.width}×${analyzed.height}px (tỷ lệ ${analyzed.aspectRatio}:1, ${viewSet.viewCount} góc nhìn), trích ${analyzed.dominantColors.length} màu chủ đạo (${analyzed.dominantColors.slice(0, 3).join(", ")}).`,
      durationMs: sharpDuration,
    });

    // Run async pipeline without blocking POST /api/jobs response
    void this.runPipeline(job, viewSet.paths, input);

    return job;
  }

  private async runPipeline(
    job: JobRecord,
    viewPaths: Partial<Record<ProductViewAngle, string>>,
    input: CreateJobInput
  ): Promise<void> {
    const normalizedImagePath = viewPaths.front!;
    const extraImagePaths = (["back", "left", "right"] as const)
      .map((a) => viewPaths[a])
      .filter((p): p is string => Boolean(p));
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
      const codexStep = this.pushTrace(job, {
        agent: "codex",
        title: "Codex Vision đang phân tích ảnh sản phẩm",
        status: "running",
        detail:
          "Đọc hình ảnh trực tiếp qua codex.cmd exec -i (thường mất 30–90 giây tùy độ phức tạp ảnh)...",
      });

      let currentBlueprint: ProductBlueprint;
      try {
        const codexRes = await analyzeImageWithCodex({
          jobId: job.id,
          imagePath: normalizedImagePath,
          extraImagePaths,
          aspectRatio: job.aspectRatio,
          dominantColors: job.dominantColors,
          userPrompt: input.userPrompt,
        });
        currentBlueprint = codexRes.blueprint;
        job.blueprint = currentBlueprint;
        this.emit(job.id, { type: "blueprint", data: currentBlueprint });
        this.updateTrace(job, codexStep.id, {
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
        this.updateTrace(job, codexStep.id, {
          title: "Codex chuyển sang chế độ dự phòng cục bộ",
          status: "fallback",
          detail: `${err instanceof Error ? err.message : String(err)} — Đã tự động dựng bản 3D từ phân tích ảnh cục bộ.`,
        });
      }

      // Stage 2: Antigravity 3D Architect (PBR, Exploded View & QA Normalization)
      const agyStep = this.pushTrace(job, {
        agent: "antigravity",
        title: "Antigravity đang chuẩn hóa PBR & Tách lớp",
        status: "running",
        detail:
          "Kiểm tra va chạm vector Exploded View, cân chỉnh chất liệu PBR và xác thực neo chú thích 3D...",
      });

      const agyRes = refineBlueprintWithAntigravity({
        blueprint: currentBlueprint,
        dominantColors: job.dominantColors,
        userPrompt: input.userPrompt,
      });
      currentBlueprint = agyRes.blueprint;
      job.blueprint = currentBlueprint;
      this.emit(job.id, { type: "blueprint", data: currentBlueprint });
      this.updateTrace(job, agyStep.id, {
        title: "Antigravity hoàn tất chuẩn hóa 3D",
        status: "done",
        detail: agyRes.summary,
        durationMs: agyRes.durationMs,
      });

      // Stage 3: Optional External Image-to-3D GLB Provider (Single or Multi-View)
      if (input.mode === "hybrid-glb" && input.provider !== "none") {
        const angleCount = Object.keys(viewPaths).length;
        const glbStep = this.pushTrace(job, {
          agent: "image-to-3d",
          title: `Đang sinh file .GLB ${angleCount > 1 ? `(${angleCount} góc) ` : ""}qua ${input.provider.toUpperCase()}`,
          status: "running",
          detail: `Đang gửi ${angleCount} góc ảnh và chờ dựng mesh 3D PBR chi tiết cao...`,
        });

        try {
          const glbRes = await generateExternalGlb({
            jobId: job.id,
            imagePaths: viewPaths,
            provider: input.provider,
            apiKeyOverride: input.providerKey,
            onProgress: (msg) => {
              this.updateTrace(job, glbStep.id, {
                title: `Đang sinh file .GLB ${angleCount > 1 ? `(${angleCount} góc) ` : ""}qua ${input.provider.toUpperCase()}`,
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
          this.updateTrace(job, glbStep.id, {
            title: `Đã tải xong file .GLB từ ${input.provider.toUpperCase()}`,
            status: "done",
            detail: `Mesh 3D PBR (${glbRes.viewCount} góc) sẵn sàng tại ${glbRes.publicUrl}`,
            durationMs: glbRes.durationMs,
          });
        } catch (err) {
          this.updateTrace(job, glbStep.id, {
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
    preferredAgent?: "codex" | "antigravity";
  }): Promise<{ blueprint: ProductBlueprint; traceStep: AgentTraceStep }> {
    const preferred = params.preferredAgent || "codex";
    const job = this.jobs.get(params.jobId);

    let usedAgent: AgentName = preferred;
    let status: AgentStepStatus = "done";
    let result: { blueprint: ProductBlueprint; durationMs: number; summary: string };

    if (preferred === "antigravity") {
      const quick = tryApplyQuickRefinementWithAntigravity({
        blueprint: params.blueprint,
        instruction: params.instruction,
      });
      if (quick) {
        result = quick;
      } else {
        usedAgent = "codex";
        result = await refineBlueprintWithCodex({
          jobId: params.jobId,
          blueprint: params.blueprint,
          instruction: params.instruction,
        });
      }
    } else {
      try {
        const codexOut = await refineBlueprintWithCodex({
          jobId: params.jobId,
          blueprint: params.blueprint,
          instruction: params.instruction,
        });
        const normalized = refineBlueprintWithAntigravity({
          blueprint: codexOut.blueprint,
          dominantColors: job?.dominantColors || [],
          userPrompt: params.instruction,
        });
        result = {
          blueprint: normalized.blueprint,
          durationMs: codexOut.durationMs,
          summary: codexOut.summary,
        };
      } catch (codexErr) {
        const quick = tryApplyQuickRefinementWithAntigravity({
          blueprint: params.blueprint,
          instruction: params.instruction,
        });
        if (!quick) {
          throw new Error(
            `Codex không thể tinh chỉnh lúc này: ${codexErr instanceof Error ? codexErr.message : String(codexErr)}`
          );
        }
        usedAgent = "antigravity";
        status = "fallback";
        result = {
          ...quick,
          summary: `Codex tạm gián đoạn → ${quick.summary}`,
        };
      }
    }

    const traceStep: AgentTraceStep = {
      id: `step-${uuidv4().slice(0, 8)}`,
      agent: usedAgent,
      title: `Tinh chỉnh AI (${usedAgent === "antigravity" ? "Antigravity" : "Codex"})`,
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
