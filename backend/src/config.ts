import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import type { External3DProvider, HealthResponse } from "@forma3d/shared";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT_DIR = path.resolve(__dirname, "..", "..");
dotenv.config({ path: path.join(ROOT_DIR, ".env") });

const APPDATA =
  process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");

const DEFAULT_CODEX_BIN =
  process.platform === "win32"
    ? path.join(APPDATA, "npm", "codex.cmd")
    : "codex";

export const CONFIG = {
  port: Number(process.env.PORT || 3001),
  rootDir: ROOT_DIR,
  storageDir: path.join(ROOT_DIR, "backend", "storage"),
  uploadsDir: path.join(ROOT_DIR, "backend", "storage", "uploads"),
  modelsDir: path.join(ROOT_DIR, "backend", "storage", "models"),
  jobsDir: path.join(ROOT_DIR, "backend", "storage", "jobs"),
  schemaPath: path.join(
    ROOT_DIR,
    "shared",
    "schemas",
    "product-blueprint.schema.json"
  ),
  codexBin: process.env.CODEX_BIN?.trim() || DEFAULT_CODEX_BIN,
  agentTimeoutMs: Number(process.env.AGENT_TIMEOUT_MS || 150000),
} as const;

export function ensureStorageDirs(): void {
  for (const dir of [
    CONFIG.storageDir,
    CONFIG.uploadsDir,
    CONFIG.modelsDir,
    CONFIG.jobsDir,
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function getConfiguredProviders(): External3DProvider[] {
  const providers: External3DProvider[] = [];
  if (process.env.TRIPO_API_KEY?.trim()) providers.push("tripo");
  if (process.env.FAL_API_KEY?.trim()) providers.push("fal");
  if (process.env.MESHY_API_KEY?.trim()) providers.push("meshy");
  return providers;
}

export function getDefaultGlbProvider(): External3DProvider {
  return getConfiguredProviders()[0] ?? "none";
}

export function detectEnvironmentHealth(): HealthResponse {
  const codexAvailable =
    CONFIG.codexBin === "codex" ? true : fs.existsSync(CONFIG.codexBin);
  const configuredProviders = getConfiguredProviders();

  return {
    ok: true,
    codexAvailable,
    antigravityAvailable: true,
    antigravityEngine: "Antigravity 3D Architect (PBR & QA)",
    configuredProviders,
    defaultGlbProvider: configuredProviders[0] ?? "none",
  };
}
