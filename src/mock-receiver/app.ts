import { createHmac, timingSafeEqual } from "node:crypto";
import express, { type Request } from "express";

const app = express();
let lastReceivedHost: string | undefined;

export function getLastReceivedHost() {
  return lastReceivedHost;
}

app.use((req, _res, next) => {
  lastReceivedHost = req.get("host");
  next();
});
// Capture the exact bytes received before Express parses the JSON.
type RawBodyRequest = Request & {
  rawBody?: Buffer;
};

app.use(
  express.json({
    verify(req, _res, buffer) {
      (req as RawBodyRequest).rawBody = Buffer.from(buffer);
    },
  }),
);

// Mock receiver's deduplication store.
// This is intentionally in-memory, suitable for development and tests only.
const processedEventIds = new Set<string>();

// Normal successful response
app.post("/200", async (req, res) => {
  console.log("[200] Received:", req.body);

  await new Promise((resolve) => setTimeout(resolve, 500));
  res.status(200).json({
    message: "Request received successfully",
  });
});

// Simulate an internal server error
app.post("/500", (req, res) => {
  console.log("[500] Received:", req.body);

  res.status(500).json({
    message: "Internal server error",
  });
});

// Simulate rate limiting
app.post("/429", (req, res) => {
  console.log("[429] Received:", req.body);

  res.setHeader("Retry-After", "10");
  res.status(429).json({
    message: "Too many requests",
  });
});

app.post("/400", (req, res) => {
  console.log("[400] Received:", req.body);
  res.status(400).json({ message: "Bad request" });
});

// Simulate a receiver that takes too long to respond
app.post("/timeout", (req, res) => {
  console.log("[timeout] Received:", req.body);

  const timer = setTimeout(() => {
    res.status(200).json({
      message: "Delayed response",
    });
  }, 15_000);

  // Clean up the timer if the client disconnects first.
  res.on("close", () => {
    clearTimeout(timer);
  });
});

// Simulate processing a request, then dropping the connection
app.post("/drop", (req, res) => {
  console.log("[drop] Processed request:", req.body);

  // Close the underlying TCP connection without sending a response.
  req.socket.destroy();
});

// Verify and process signed Relaybox webhooks
app.post("/webhook", (req, res) => {
  const rawBody = (req as RawBodyRequest).rawBody;

  const eventId = req.get("Relaybox-Event-Id");
  const timestamp = req.get("Relaybox-Timestamp");
  const signatureHeader = req.get("Relaybox-Signature");

  // Ensure all required information is present.
  if (!rawBody || !eventId || !timestamp || !signatureHeader) {
    return res.status(400).json({
      error: "Missing required webhook information",
    });
  }

  // Validate the timestamp format.
  if (!/^\d+$/.test(timestamp)) {
    return res.status(400).json({
      error: "Invalid timestamp",
    });
  }

  // Expected format: sha256=<64 hexadecimal characters>
  const signatureMatch = /^sha256=([a-f0-9]{64})$/i.exec(signatureHeader);

  if (!signatureMatch) {
    return res.status(400).json({
      error: "Invalid signature format",
    });
  }

  // This is the same secret configured in the sender's test fixture.
  const signingSecret = "test-signing-secret";

  // Recalculate the signature using the exact raw request bytes.
  const expectedSignature = createHmac("sha256", signingSecret)
    .update(`${timestamp}.`)
    .update(rawBody)
    .digest();

  const receivedSignature = Buffer.from(signatureMatch[1], "hex");

  // timingSafeEqual requires buffers of equal length.
  if (
    expectedSignature.length !== receivedSignature.length ||
    !timingSafeEqual(expectedSignature, receivedSignature)
  ) {
    return res.status(401).json({
      error: "Invalid signature",
    });
  }

  // The signature is valid. Now validate the parsed event envelope.
  const body = req.body;

  if (
    typeof body !== "object" ||
    body === null ||
    typeof body.id !== "string" ||
    typeof body.eventType !== "string" ||
    typeof body.createdAt !== "string"
  ) {
    return res.status(400).json({
      error: "Invalid event envelope",
    });
  }

  // The header and signed payload must identify the same event.
  if (body.id !== eventId) {
    return res.status(400).json({
      error: "Event ID mismatch",
    });
  }

  // Deduplicate using the stable Event.id.
  if (processedEventIds.has(eventId)) {
    console.log(`[webhook] Duplicate event ignored: ${eventId}`);

    return res.status(200).json({
      message: "Duplicate event ignored",
      duplicate: true,
    });
  }

  // Simulate processing the event.
  processedEventIds.add(eventId);

  console.log("[webhook] Processed event:", {
    id: body.id,
    eventType: body.eventType,
    payload: body.payload,
  });

  return res.status(200).json({
    message: "Event processed successfully",
    duplicate: false,
  });
});

app.post("/redirect", (_req, res) => {
  res.redirect(302, "/200");
});
export default app;
