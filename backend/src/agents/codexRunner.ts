import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  ProductBlueprintSchema,
  type ProductBlueprint,
} from "@forma3d/shared";
import { CONFIG, ensureStorageDirs } from "../config.js";
import { terminateProcessTree } from "./processUtils.js";

export interface CodexRunResult {
  blueprint: ProductBlueprint;
  durationMs: number;
  summary: string;
}

function runCodexProcess(
  args: string[],
  stdinPrompt: string,
  timeoutMs: number
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const isWindowsCmd =
      process.platform === "win32" &&
      CONFIG.codexBin.toLowerCase().endsWith(".cmd");

    const command = isWindowsCmd ? "cmd.exe" : CONFIG.codexBin;
    const finalArgs = isWindowsCmd
      ? ["/d", "/s", "/c", CONFIG.codexBin, ...args]
      : args;

    const child = spawn(command, finalArgs, {
      cwd: CONFIG.rootDir,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };

    const timer = setTimeout(() => {
      terminateProcessTree(child);
      finish(() =>
        reject(
          new Error(
            `Codex CLI quá thời gian chờ (${Math.round(timeoutMs / 1000)}s)`
          )
        )
      );
    }, timeoutMs);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (err) => {
      finish(() => reject(err));
    });
    child.on("close", (code) => {
      finish(() =>
        resolve({ code, stdout: stdout.trim(), stderr: stderr.trim() })
      );
    });

    child.stdin.write(stdinPrompt, "utf8");
    child.stdin.end();
  });
}

export async function analyzeImageWithCodex(params: {
  jobId: string;
  imagePath: string;
  extraImagePaths?: string[];
  aspectRatio: number;
  dominantColors: string[];
  userPrompt?: string;
}): Promise<CodexRunResult> {
  ensureStorageDirs();
  const startedAt = Date.now();
  const outJsonPath = path.join(
    CONFIG.jobsDir,
    `${params.jobId}-codex-blueprint.json`
  );

  const prompt = [
    "You are an expert 3D Industrial Designer & E-Commerce Product Analyst.",
    "Inspect the attached e-commerce product image carefully and design an interactive multi-part 3D procedural assembly (`ProductBlueprint`) that faithfully represents the product's silhouette, proportions, materials, and visual details.",
    "",
    "Strict design rules:",
    "- Write `productName`, `summary`, part `name`/`role`, `colorVariants[].name`, and `hotspots[].title`/`description`/`specValue` in crisp, natural Vietnamese.",
    "- Center the whole product near origin `[0, 0, 0]`, fitting within roughly `[-1.5, 1.5]` units in X/Y/Z so it sits cleanly on a studio turntable.",
    "- Geometry unit convention (CRITICAL): EVERY geometryType has unit outer diameter/size = 1.0 before `scale` is applied (`roundedBox`, `cylinder`, `sphere`, `cone`, `capsule`, `torus`, and `reliefPlane` all have width/height/depth = 1.0 at scale `[1, 1, 1]`). So a `torus` ring around a cylinder of diameter `1.08` MUST have XY scale around `1.08`, NOT `2.16`.",
    "- Create between 5 and 11 distinct, well-proportioned `parts` using `roundedBox`, `cylinder`, `capsule`, `sphere`, `torus`, or `cone`.",
    "- Do NOT invent a floating `reliefPlane` billboard with the source image pasted on it for sculptural, rounded, or transparent products (such as a clear glass bottle without a flat printed label). Use `textureRole: \"solid\"` for all structural 3D parts; only use `textureRole: \"heroFront\"` on a real flat front label/screen/panel that genuinely exists on the product.",
    "- Give each part a meaningful non-overlapping `explodeVector` (magnitude 0.3 to 1.4) so Exploded View reveals the product structure cleanly.",
    "- Provide 3 to 4 realistic `colorVariants` and 4 to 5 `hotspots` anchored to real `targetPartId`s.",
    `- Image metadata: aspectRatio=${params.aspectRatio}, dominantColors=${params.dominantColors.join(", ")}, id="bp-${params.jobId}".`,
    params.userPrompt?.trim()
      ? `- Extra user instruction: ${params.userPrompt.trim()}`
      : "",
    "Output ONLY the JSON matching the provided output schema.",
  ]
    .filter(Boolean)
    .join("\n");

  const allImagePaths = [params.imagePath, ...(params.extraImagePaths || [])];
  const imageFlags: string[] = [];
  for (const p of allImagePaths) {
    imageFlags.push("-i", p);
  }

  const args = [
    "exec",
    "-c",
    'approval_policy="never"',
    ...imageFlags,
    "--output-schema",
    CONFIG.schemaPath,
    "-o",
    outJsonPath,
    "-s",
    "read-only",
    "--ephemeral",
    "--skip-git-repo-check",
    "-",
  ];

  const res = await runCodexProcess(args, prompt, CONFIG.agentTimeoutMs);
  if (res.code !== 0) {
    throw new Error(
      `Codex exited with code ${res.code}: ${res.stderr || res.stdout}`
    );
  }

  if (!fs.existsSync(outJsonPath)) {
    throw new Error("Codex completed without writing output JSON file.");
  }

  const rawText = fs.readFileSync(outJsonPath, "utf8");
  const parsed = ProductBlueprintSchema.parse(JSON.parse(rawText));
  const durationMs = Date.now() - startedAt;

  return {
    blueprint: parsed,
    durationMs,
    summary: `Codex Vision đã phân tích ảnh và dựng ${parsed.parts.length} bộ phận, ${parsed.hotspots.length} điểm chú thích, ${parsed.colorVariants.length} phối màu.`,
  };
}

export async function refineBlueprintWithCodex(params: {
  jobId: string;
  blueprint: ProductBlueprint;
  instruction: string;
}): Promise<CodexRunResult> {
  ensureStorageDirs();
  const startedAt = Date.now();
  const outJsonPath = path.join(
    CONFIG.jobsDir,
    `${params.jobId}-codex-refine-${Date.now()}.json`
  );

  const prompt = [
    "You are a 3D Product Studio Architect. Update the following `ProductBlueprint` JSON according to the user's Vietnamese instruction.",
    "Preserve all valid IDs and proportions unless explicitly asked to change them. Keep natural Vietnamese copy.",
    "",
    `User instruction: ${params.instruction}`,
    "",
    "Current ProductBlueprint JSON:",
    JSON.stringify(params.blueprint),
  ].join("\n");

  const args = [
    "exec",
    "-c",
    'approval_policy="never"',
    "--output-schema",
    CONFIG.schemaPath,
    "-o",
    outJsonPath,
    "-s",
    "read-only",
    "--ephemeral",
    "--skip-git-repo-check",
    "-",
  ];

  const res = await runCodexProcess(args, prompt, CONFIG.agentTimeoutMs);
  if (res.code !== 0 || !fs.existsSync(outJsonPath)) {
    throw new Error(
      `Codex refine failed (${res.code}): ${res.stderr || res.stdout}`
    );
  }

  const rawText = fs.readFileSync(outJsonPath, "utf8");
  const parsed = ProductBlueprintSchema.parse(JSON.parse(rawText));
  return {
    blueprint: parsed,
    durationMs: Date.now() - startedAt,
    summary: `Codex đã cập nhật mô hình theo yêu cầu: "${params.instruction}"`,
  };
}
