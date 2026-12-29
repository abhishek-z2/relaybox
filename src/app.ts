import express from "express";
import { requireApiKey } from "./middleware/require-api-key.js";
import endpointRouter from "./routes/endpoints.js";
import eventRouter from "./routes/events.js";
import deliveryRouter from "./routes/deliveries.js";
import { rateLimit } from "./middleware/rate-limit.js";
import dashboardRouter from "./routes/dashboard.js";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./lib/auth.js";
import workspaceRouter from "./routes/workspaces.js";
import apiKeyRouter from "./routes/api-keys.js";

const app = express();

app.all("/api/auth/*splat", toNodeHandler(auth)); // better auth is framework agnostic. it needs raw body

app.use(express.json());

app.use("/api/workspaces", workspaceRouter);

app.use("/api/events", eventRouter);
app.use("/api/endpoints", endpointRouter);
app.use("/api/deliveries", deliveryRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/api-keys", apiKeyRouter);

app.use("/api", requireApiKey, rateLimit);

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
  });
});

export default app;
