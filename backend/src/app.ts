import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import cors from "cors";
import { CONFIG, ensureStorageDirs } from "./config.js";
import { jobsRouter } from "./routes/jobsRouter.js";

export function createApp() {
  ensureStorageDirs();
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: "5mb" }));

  app.use("/assets/uploads", express.static(CONFIG.uploadsDir));
  app.use("/assets/models", express.static(CONFIG.modelsDir));
  app.use("/api", jobsRouter);

  app.use(
    (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      const message =
        err instanceof Error ? err.message : "Lỗi hệ thống không xác định.";
      res.status(400).json({ error: message });
    }
  );

  return app;
}
