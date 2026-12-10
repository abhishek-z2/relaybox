import express from "express";

const app = express();

app.use(express.json());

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

export default app;
