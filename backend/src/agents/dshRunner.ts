import { spawn } from "node:child_process";
import fs from "node:fs";
import {
  ProductBlueprintSchema,
  type ProductBlueprint,
} from "@forma3d/shared";
import { CONFIG } from "../config.js";

export interface DshRunResult {
  blueprint: ProductBlueprint;
  durationMs: number;
  summary: string;
}

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("DeepSeek Harness response did not contain valid JSON.");
  }
}

function runDshHeadless(
  stdinPrompt: string,
  timeoutMs: number
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(CONFIG.dshExe)) {
      reject(
        new Error(`DeepSeek Harness executable not found at ${CONFIG.dshExe}`)
      );
      return;
    }

    const cliArgs = ["--expose-internals", CONFIG.dshCliJs, "--profile", "headless"];
    if (fs.existsSync(CONFIG.dshDesktopPatch)) {
      cliArgs.push("--patch", CONFIG.dshDesktopPatch);
    }
    if (fs.existsSync(CONFIG.dshEnableCredsPatch)) {
      cliArgs.push("--patch", CONFIG.dshEnableCredsPatch);
    }
    cliArgs.push(
      "--permission-mode",
      "read-only",
      "--approval-policy",
      "never",
      "-"
    );

    const child = spawn(CONFIG.dshExe, cliArgs, {
      cwd: CONFIG.rootDir,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: "1",
      },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new Error(`DeepSeek Harness timed out after ${timeoutMs}ms`));
        return;
      }
      resolve({ code, stdout: stdout.trim(), stderr: stderr.trim() });
    });

    child.stdin.write(stdinPrompt, "utf8");
    child.stdin.end();
  });
}

export async function refineBlueprintWithDsh(params: {
  blueprint: ProductBlueprint;
  dominantColors: string[];
  userPrompt?: string;
}): Promise<DshRunResult> {
  const startedAt = Date.now();
  const prompt = [
    "You are DeepSeek Harness acting as a 3D PBR Scene Architect & E-Commerce QA Reviewer.",
    "Do NOT call any tools or edit files. Respond ONLY with a single raw valid JSON object conforming strictly to the exact schema of the input ProductBlueprint.",
    "Tasks:",
    "1. Verify every part's `explodeVector` separates cleanly along distinct directions (no colliding exploded parts).",
    "2. Tune PBR `metalness`, `roughness`, `opacity`, and `finish` for realistic studio reflections.",
    "3. Ensure every hotspot's `targetPartId` exists in `parts` and polish Vietnamese e-commerce copy (`productName`, `summary`, `hotspots`, `colorVariants`) to sound crisp and premium.",
    `Image dominant colors: ${params.dominantColors.join(", ")}`,
    params.userPrompt?.trim()
      ? `User hint: ${params.userPrompt.trim()}`
      : "",
    "",
    "Input ProductBlueprint JSON:",
    JSON.stringify(params.blueprint),
  ]
    .filter(Boolean)
    .join("\n");

  const res = await runDshHeadless(prompt, CONFIG.agentTimeoutMs);
  if (res.code !== 0) {
    throw new Error(
      `DeepSeek Harness exited with code ${res.code}: ${res.stderr || res.stdout}`
    );
  }

  const parsedJson = extractJsonObject(res.stdout);
  const validated = ProductBlueprintSchema.parse(parsedJson);
  return {
    blueprint: validated,
    durationMs: Date.now() - startedAt,
    summary: `DeepSeek Harness đã tối ưu vật liệu PBR, vector tách lớp cho ${validated.parts.length} bộ phận và chuẩn hóa mô tả tiếng Việt.`,
  };
}

export async function applyUserRefinementWithDsh(params: {
  blueprint: ProductBlueprint;
  instruction: string;
}): Promise<DshRunResult> {
  const startedAt = Date.now();
  const prompt = [
    "You are DeepSeek Harness updating a 3D ProductBlueprint JSON based on a user's interactive design instruction.",
    "Do NOT call any tools or edit files. Output ONLY the updated raw valid JSON object keeping the exact schema.",
    `User instruction: ${params.instruction}`,
    "",
    "Current ProductBlueprint JSON:",
    JSON.stringify(params.blueprint),
  ].join("\n");

  const res = await runDshHeadless(prompt, CONFIG.agentTimeoutMs);
  if (res.code !== 0) {
    throw new Error(
      `DeepSeek Harness refine exited with code ${res.code}: ${res.stderr || res.stdout}`
    );
  }

  const parsedJson = extractJsonObject(res.stdout);
  const validated = ProductBlueprintSchema.parse(parsedJson);
  return {
    blueprint: validated,
    durationMs: Date.now() - startedAt,
    summary: `DeepSeek Harness đã tinh chỉnh 3D theo yêu cầu: "${params.instruction}"`,
  };
}
