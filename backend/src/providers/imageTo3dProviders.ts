import fs from "node:fs";
import path from "node:path";
import type { External3DProvider, ProductViewAngle } from "@forma3d/shared";
import { CONFIG, ensureStorageDirs } from "../config.js";

export interface ExternalGlbResult {
  glbPath: string;
  publicUrl: string;
  provider: External3DProvider;
  viewCount: number;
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

function orderedImagePaths(
  imagePaths: Partial<Record<ProductViewAngle, string>>
): string[] {
  const list: string[] = [];
  for (const angle of ["front", "back", "left", "right"] as const) {
    const p = imagePaths[angle];
    if (p) list.push(p);
  }
  return list;
}

async function runFalTrellis(
  imagePaths: Partial<Record<ProductViewAngle, string>>,
  apiKey: string,
  destPath: string,
  onProgress?: (msg: string) => void
): Promise<void> {
  const ordered = orderedImagePaths(imagePaths);
  const isMulti = ordered.length > 1;
  const endpoint = isMulti
    ? "https://queue.fal.run/fal-ai/trellis/multi"
    : "https://queue.fal.run/fal-ai/trellis";

  onProgress?.(
    isMulti
      ? `Đang gửi ${ordered.length} góc ảnh đến Fal.ai TRELLIS Multi-View...`
      : "Đang gửi ảnh đến Fal.ai TRELLIS..."
  );

  const payload = isMulti
    ? {
        image_urls: ordered.map(imageFileToDataUri),
        texture_size: 1024,
        mesh_simplify: 0.95,
      }
    : {
        image_url: imageFileToDataUri(ordered[0]),
        texture_size: 1024,
        mesh_simplify: 0.95,
      };

  const submitRes = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Key ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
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

  for (let attempt = 0; attempt < 80; attempt++) {
    await sleep(3000);
    const stRes = await fetch(submitted.status_url, {
      headers: { Authorization: `Key ${apiKey}` },
    });
    if (!stRes.ok) continue;
    const st = (await stRes.json()) as { status?: string };
    onProgress?.(
      `Fal.ai TRELLIS${isMulti ? " Multi-View" : ""}: ${st.status || "IN_PROGRESS"}`
    );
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

async function uploadToTripo(
  imagePath: string,
  apiKey: string
): Promise<string> {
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
  return imageToken;
}

async function runTripo3D(
  imagePaths: Partial<Record<ProductViewAngle, string>>,
  apiKey: string,
  destPath: string,
  onProgress?: (msg: string) => void
): Promise<void> {
  const ordered = orderedImagePaths(imagePaths);
  const isMulti = ordered.length > 1;
  onProgress?.(
    isMulti
      ? `Đang tải ${ordered.length} góc ảnh lên Tripo3D Multi-View...`
      : "Đang tải ảnh lên Tripo3D..."
  );

  let taskBody: Record<string, unknown>;
  if (isMulti) {
    // Tripo v2 multiview_to_model expects positional [front, left, back, right] slots
    const slots: Array<Record<string, string>> = [];
    for (const angle of ["front", "left", "back", "right"] as const) {
      const p = imagePaths[angle];
      if (p) {
        const token = await uploadToTripo(p, apiKey);
        slots.push({ type: "png", file_token: token });
      } else {
        slots.push({});
      }
    }
    taskBody = {
      type: "multiview_to_model",
      files: slots,
      texture: true,
      pbr: true,
      texture_quality: "detailed",
    };
  } else {
    const token = await uploadToTripo(ordered[0], apiKey);
    taskBody = {
      type: "image_to_model",
      file: { type: "png", file_token: token },
      texture: true,
      pbr: true,
      texture_quality: "detailed",
    };
  }

  const taskRes = await fetch("https://api.tripo3d.ai/v2/openapi/task", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(taskBody),
  });
  if (!taskRes.ok) {
    throw new Error(`Tripo3D task lỗi HTTP ${taskRes.status}`);
  }
  const taskJson = (await taskRes.json()) as { data?: { task_id?: string } };
  const taskId = taskJson.data?.task_id;
  if (!taskId) throw new Error("Tripo3D không trả về task_id.");

  for (let attempt = 0; attempt < 80; attempt++) {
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
      `Tripo3D${isMulti ? " Multi-View" : ""}: ${status || "running"} (${pollJson.data?.progress ?? 0}%)`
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
  imagePaths: Partial<Record<ProductViewAngle, string>>,
  apiKey: string,
  destPath: string,
  onProgress?: (msg: string) => void
): Promise<void> {
  const ordered = orderedImagePaths(imagePaths);
  const isMulti = ordered.length > 1;
  const endpoint = isMulti
    ? "https://api.meshy.ai/openapi/v1/multi-image-to-3d"
    : "https://api.meshy.ai/openapi/v1/image-to-3d";

  onProgress?.(
    isMulti
      ? `Đang gửi ${ordered.length} góc ảnh đến Meshy Multi-Image PBR...`
      : "Đang gửi ảnh đến Meshy Image-to-3D..."
  );

  const payload = isMulti
    ? {
        image_urls: ordered.map(imageFileToDataUri),
        should_texture: true,
        enable_pbr: true,
      }
    : {
        image_url: imageFileToDataUri(ordered[0]),
        should_texture: true,
        enable_pbr: true,
      };

  const createRes = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!createRes.ok) {
    throw new Error(`Meshy trả về lỗi HTTP ${createRes.status}`);
  }
  const created = (await createRes.json()) as { result?: string };
  const taskId = created.result;
  if (!taskId) throw new Error("Meshy không trả về task ID.");

  for (let attempt = 0; attempt < 80; attempt++) {
    await sleep(3000);
    const pollRes = await fetch(`${endpoint}/${taskId}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!pollRes.ok) continue;
    const pollJson = (await pollRes.json()) as {
      status?: string;
      progress?: number;
      model_urls?: { glb?: string };
    };
    onProgress?.(
      `Meshy${isMulti ? " Multi-Image" : ""}: ${pollJson.status || "IN_PROGRESS"} (${pollJson.progress ?? 0}%)`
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
  imagePaths: Partial<Record<ProductViewAngle, string>>;
  provider: External3DProvider;
  apiKeyOverride?: string;
  onProgress?: (message: string) => void;
}): Promise<ExternalGlbResult> {
  if (params.provider === "none") {
    throw new Error("Chưa chọn nhà cung cấp Image-to-3D (.glb).");
  }

  const ordered = orderedImagePaths(params.imagePaths);
  if (!ordered.length) {
    throw new Error("Thiếu ảnh sản phẩm để gửi tới dịch vụ dựng .glb.");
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
    await runFalTrellis(params.imagePaths, apiKey, destPath, params.onProgress);
  } else if (params.provider === "tripo") {
    await runTripo3D(params.imagePaths, apiKey, destPath, params.onProgress);
  } else if (params.provider === "meshy") {
    await runMeshy(params.imagePaths, apiKey, destPath, params.onProgress);
  }

  return {
    glbPath: destPath,
    publicUrl: `/assets/models/${filename}`,
    provider: params.provider,
    viewCount: ordered.length,
    durationMs: Date.now() - startedAt,
  };
}
