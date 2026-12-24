import express from "express";
import { requireApiKey } from "./middleware/require-api-key.js";
import endpointRouter from "./routes/endpoints.js";
import eventRouter from "./routes/events.js";
import deliveryRouter from "./routes/deliveries.js";
import { rateLimit } from "./middleware/rate-limit.js";
import authRouter from "./routes/auth.js";
import dashboardRouter from "./routes/dashboard.js";

const app = express();

app.use(express.json());

app.use("/api", requireApiKey, rateLimit);

app.use("/api/endpoints", endpointRouter);
app.use("/api/events", eventRouter);
app.use("/api/deliveries", deliveryRouter);
app.use("/api/auth", authRouter);
app.use("/api/dashboard", dashboardRouter);

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
  });
});

export default app;
