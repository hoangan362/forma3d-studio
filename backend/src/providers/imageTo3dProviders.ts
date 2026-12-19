import fs from "node:fs";
import path from "node:path";
import type { External3DProvider } from "@forma3d/shared";
import { CONFIG, ensureStorageDirs } from "../config.js";

export interface ExternalGlbResult {
  glbPath: string;
  publicUrl: string;
  provider: External3DProvider;
  durationMs: number;
}

function resolveApiKey(
  provider: External3DProvider,
  overrideKey?: string
): string | null {
  if (overrideKey?.trim()) return overrideKey.trim();
  if (provider === "fal") return process.env.FAL_API_KEY?.trim() || null;
  if (provider === "tripo") return process.env.TRIPO_API_KEY?.trim() || null;
  if (provider === "meshy") return process.env.MESHY_API_KEY?.trim() || null;
  return null;
}

function imageFileToDataUri(imagePath: string): string {
  const bytes = fs.readFileSync(imagePath);
  const ext = path.extname(imagePath).toLowerCase();
  const mime =
    ext === ".jpg" || ext === ".jpeg"
      ? "image/jpeg"
      : ext === ".webp"
        ? "image/webp"
        : "image/png";
  return `data:${mime};base64,${bytes.toString("base64")}`;
}

async function downloadBinary(url: string, destPath: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Không thể tải file .glb từ provider (HTTP ${res.status})`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destPath, buffer);
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function runFalTrellis(
  imagePath: string,
  apiKey: string,
  destPath: string,
  onProgress?: (msg: string) => void
): Promise<void> {
  const dataUri = imageFileToDataUri(imagePath);
  onProgress?.("Đang gửi ảnh đến Fal.ai TRELLIS...");

  const submitRes = await fetch("https://queue.fal.run/fal-ai/trellis", {
    method: "POST",
    headers: {
      Authorization: `Key ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      image_url: dataUri,
      texture_size: 1024,
      mesh_simplify: 0.95,
    }),
  });

  if (!submitRes.ok) {
    throw new Error(`Fal.ai trả về lỗi HTTP ${submitRes.status}`);
  }

  const submitted = (await submitRes.json()) as {
    status_url?: string;
    response_url?: string;
    model_mesh?: { url?: string };
  };

  if (submitted.model_mesh?.url) {
    await downloadBinary(submitted.model_mesh.url, destPath);
    return;
  }

  if (!submitted.status_url || !submitted.response_url) {
    throw new Error("Phản hồi Fal.ai không chứa status_url/response_url.");
  }

  for (let attempt = 0; attempt < 60; attempt++) {
    await sleep(3000);
    const stRes = await fetch(submitted.status_url, {
      headers: { Authorization: `Key ${apiKey}` },
    });
    if (!stRes.ok) continue;
    const st = (await stRes.json()) as { status?: string };
    onProgress?.(`Fal.ai TRELLIS: ${st.status || "IN_PROGRESS"}`);
    if (st.status === "COMPLETED") {
      const finalRes = await fetch(submitted.response_url, {
        headers: { Authorization: `Key ${apiKey}` },
      });
      const finalData = (await finalRes.json()) as {
        model_mesh?: { url?: string };
      };
      const meshUrl = finalData.model_mesh?.url;
      if (!meshUrl) throw new Error("Fal.ai không trả về URL file .glb.");
      await downloadBinary(meshUrl, destPath);
      return;
    }
    if (st.status === "FAILED") {
      throw new Error("Fal.ai TRELLIS báo tạo mô hình thất bại.");
    }
  }

  throw new Error("Fal.ai TRELLIS quá thời gian chờ.");
}

async function runTripo3D(
  imagePath: string,
  apiKey: string,
  destPath: string,
  onProgress?: (msg: string) => void
): Promise<void> {
  onProgress?.("Đang tải ảnh lên Tripo3D...");
  const form = new FormData();
  const blob = new Blob([fs.readFileSync(imagePath)], { type: "image/png" });
  form.append("file", blob, path.basename(imagePath));

  const uploadRes = await fetch("https://api.tripo3d.ai/v2/openapi/upload", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  if (!uploadRes.ok) {
    throw new Error(`Tripo3D upload lỗi HTTP ${uploadRes.status}`);
  }
  const uploadJson = (await uploadRes.json()) as {
    data?: { image_token?: string };
  };
  const imageToken = uploadJson.data?.image_token;
  if (!imageToken) throw new Error("Tripo3D không trả về image_token.");

  const taskRes = await fetch("https://api.tripo3d.ai/v2/openapi/task", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      type: "image_to_model",
      file: { type: "png", file_token: imageToken },
    }),
  });
  if (!taskRes.ok) {
    throw new Error(`Tripo3D task lỗi HTTP ${taskRes.status}`);
  }
  const taskJson = (await taskRes.json()) as { data?: { task_id?: string } };
  const taskId = taskJson.data?.task_id;
  if (!taskId) throw new Error("Tripo3D không trả về task_id.");

  for (let attempt = 0; attempt < 60; attempt++) {
    await sleep(3000);
    const pollRes = await fetch(
      `https://api.tripo3d.ai/v2/openapi/task/${taskId}`,
      { headers: { Authorization: `Bearer ${apiKey}` } }
    );
    if (!pollRes.ok) continue;
    const pollJson = (await pollRes.json()) as {
      data?: {
        status?: string;
        progress?: number;
        output?: { model?: string; pbr_model?: string };
      };
    };
    const status = pollJson.data?.status;
    onProgress?.(
      `Tripo3D: ${status || "running"} (${pollJson.data?.progress ?? 0}%)`
    );
    if (status === "success") {
      const url =
        pollJson.data?.output?.pbr_model || pollJson.data?.output?.model;
      if (!url) throw new Error("Tripo3D hoàn tất nhưng không có URL .glb.");
      await downloadBinary(url, destPath);
      return;
    }
    if (status === "failed" || status === "cancelled") {
      throw new Error(`Tripo3D dừng với trạng thái: ${status}`);
    }
  }

  throw new Error("Tripo3D quá thời gian chờ.");
}

async function runMeshy(
  imagePath: string,
  apiKey: string,
  destPath: string,
  onProgress?: (msg: string) => void
): Promise<void> {
  onProgress?.("Đang gửi ảnh đến Meshy Image-to-3D...");
  const dataUri = imageFileToDataUri(imagePath);

  const createRes = await fetch("https://api.meshy.ai/openapi/v1/image-to-3d", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      image_url: dataUri,
      enable_pbr: true,
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Meshy trả về lỗi HTTP ${createRes.status}`);
  }
  const created = (await createRes.json()) as { result?: string };
  const taskId = created.result;
  if (!taskId) throw new Error("Meshy không trả về task ID.");

  for (let attempt = 0; attempt < 60; attempt++) {
    await sleep(3000);
    const pollRes = await fetch(
      `https://api.meshy.ai/openapi/v1/image-to-3d/${taskId}`,
      { headers: { Authorization: `Bearer ${apiKey}` } }
    );
    if (!pollRes.ok) continue;
    const pollJson = (await pollRes.json()) as {
      status?: string;
      progress?: number;
      model_urls?: { glb?: string };
    };
    onProgress?.(
      `Meshy: ${pollJson.status || "IN_PROGRESS"} (${pollJson.progress ?? 0}%)`
    );
    if (pollJson.status === "SUCCEEDED") {
      const glbUrl = pollJson.model_urls?.glb;
      if (!glbUrl) throw new Error("Meshy hoàn tất nhưng không có URL .glb.");
      await downloadBinary(glbUrl, destPath);
      return;
    }
    if (pollJson.status === "FAILED" || pollJson.status === "EXPIRED") {
      throw new Error(`Meshy báo lỗi: ${pollJson.status}`);
    }
  }

  throw new Error("Meshy quá thời gian chờ.");
}

export async function generateExternalGlb(params: {
  jobId: string;
  imagePath: string;
  provider: External3DProvider;
  apiKeyOverride?: string;
  onProgress?: (message: string) => void;
}): Promise<ExternalGlbResult> {
  if (params.provider === "none") {
    throw new Error("Chưa chọn nhà cung cấp Image-to-3D (.glb).");
  }

  const apiKey = resolveApiKey(params.provider, params.apiKeyOverride);
  if (!apiKey) {
    throw new Error(
      `Thiếu API Key cho ${params.provider.toUpperCase()}. Hãy nhập key trong Cài đặt API hoặc file .env.`
    );
  }

  ensureStorageDirs();
  const startedAt = Date.now();
  const filename = `${params.jobId}.glb`;
  const destPath = path.join(CONFIG.modelsDir, filename);

  if (params.provider === "fal") {
    await runFalTrellis(params.imagePath, apiKey, destPath, params.onProgress);
  } else if (params.provider === "tripo") {
    await runTripo3D(params.imagePath, apiKey, destPath, params.onProgress);
  } else if (params.provider === "meshy") {
    await runMeshy(params.imagePath, apiKey, destPath, params.onProgress);
  }

  return {
    glbPath: destPath,
    publicUrl: `/assets/models/${filename}`,
    provider: params.provider,
    durationMs: Date.now() - startedAt,
  };
}
