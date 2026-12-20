import { spawn, type ChildProcess } from "node:child_process";

/**
 * Terminates a spawned process and its entire child tree on Windows (`cmd.exe` -> `node`/`codex`).
 */
export function terminateProcessTree(child: ChildProcess): void {
  const pid = child.pid;
  if (process.platform === "win32" && typeof pid === "number") {
    try {
      const killer = spawn("taskkill", ["/pid", String(pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      });
      killer.unref();
    } catch {
      // Fallback below
    }
  }
  try {
    child.kill();
  } catch {
    // Ignore if already exited
  }
}
