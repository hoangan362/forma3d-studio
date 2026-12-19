import { CONFIG } from "./config.js";
import { createApp } from "./app.js";

const app = createApp();

app.listen(CONFIG.port, () => {
  console.log(
    `[Forma3D API] Listening on http://localhost:${CONFIG.port} (Codex + DeepSeek Harness Runtime)`
  );
});
