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

const LOCAL_APPDATA =
  process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
const APPDATA =
  process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");

const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
const DSH_APP_DIR =
  process.env.DSH_APP_DIR ||
  path.join(LOCAL_APPDATA, "Programs", "DeepSeek Harness");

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
  dshHome: DSH_HOME,
  dshExe:
    process.env.DSH_EXE?.trim() ||
    path.join(DSH_APP_DIR, "DeepSeek Harness.exe"),
  dshCliJs: path.join(
    DSH_APP_DIR,
    "resources",
    "app.asar",
    "dsh",
    "node_modules",
    "@deepseek-ai",
    "dsh-desktop-host",
    "lib",
    "cli.js"
  ),
  dshDesktopPatch: path.join(
    DSH_HOME,
    "profiles",
    "desktop",
    "cordis.patch.yml"
  ),
  dshEnableCredsPatch:
    process.env.DSH_ENABLE_CREDS_PATCH?.trim() ||
    path.join(
      os.homedir(),
      ".gemini",
      "antigravity",
      "scratch",
      "deepseek-harness-mcp",
      "enable-creds.yml"
    ),
  agentTimeoutMs: Number(process.env.AGENT_TIMEOUT_MS || 120000),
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

export function getDshDefaultModel(): string | null {
  if (!fs.existsSync(CONFIG.dshDesktopPatch)) return null;
  try {
    const text = fs.readFileSync(CONFIG.dshDesktopPatch, "utf8");
    const match = text.match(
      /id:\s*agent-default-model[\s\S]*?model:\s*([^\r\n]+)/
    );
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

export function getConfiguredProviders(): External3DProvider[] {
  const providers: External3DProvider[] = [];
  if (process.env.FAL_API_KEY?.trim()) providers.push("fal");
  if (process.env.TRIPO_API_KEY?.trim()) providers.push("tripo");
  if (process.env.MESHY_API_KEY?.trim()) providers.push("meshy");
  return providers;
}

export function detectEnvironmentHealth(): HealthResponse {
  const codexAvailable =
    CONFIG.codexBin === "codex" ? true : fs.existsSync(CONFIG.codexBin);
  const dshAvailable = fs.existsSync(CONFIG.dshExe);

  return {
    ok: true,
    codexAvailable,
    dshAvailable,
    dshModel: dshAvailable ? getDshDefaultModel() : null,
    configuredProviders: getConfiguredProviders(),
  };
}
