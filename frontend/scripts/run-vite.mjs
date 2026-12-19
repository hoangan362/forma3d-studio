import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");
const tmpDir = path.join(frontendDir, ".tmp");
fs.mkdirSync(tmpDir, { recursive: true });

const viteBin = path.resolve(
  frontendDir,
  "..",
  "node_modules",
  "vite",
  "bin",
  "vite.js"
);
const args = process.argv.slice(2);

const child = spawn(process.execPath, [viteBin, ...args], {
  cwd: frontendDir,
  stdio: "inherit",
  env: {
    ...process.env,
    TEMP: tmpDir,
    TMP: tmpDir,
  },
});

child.on("close", (code) => {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup errors
  }
  process.exit(code ?? 1);
});
