import express from "express";
import { requireApiKey } from "./middleware/require-api-key.js";
import endpointRouter from "./routes/endpoints.js";
import eventRouter from "./routes/events.js";

const app = express();

app.use(express.json());

app.use("/api/endpoints", endpointRouter);
app.use("/api/events", eventRouter);

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
  });
});

app.get("/protected", requireApiKey, (req, res) => {
  res.json({ ownerId: req.auth!.ownerId });
});
export default app;
