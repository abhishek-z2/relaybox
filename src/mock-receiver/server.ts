import app from "./app.js";

const PORT = Number(process.env.MOCK_RECEIVER_PORT ?? 4001);

app.listen(PORT, () => {
  console.log(`Mock receiver running on port ${PORT}`);
});
