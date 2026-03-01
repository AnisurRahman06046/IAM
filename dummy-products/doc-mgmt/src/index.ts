import express from "express";
import cors from "cors";
import { parseUser } from "./middleware/parse-user.js";
import { documentRoutes } from "./routes/documents.js";

const app = express();
const PORT = process.env.PORT || 4002;

app.use(cors());
app.use(express.json());
app.use(parseUser);

app.get("/api/visa/documents/health", (_req, res) => {
  res.json({ status: "ok", service: "doc-mgmt", port: PORT });
});

// APISIX routes /api/visa/documents/* to this service
app.use("/api/visa/documents", documentRoutes);

app.listen(PORT, () => {
  console.log(`doc-mgmt running on port ${PORT}`);
});
