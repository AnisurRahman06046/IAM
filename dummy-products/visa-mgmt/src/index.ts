import express from "express";
import cors from "cors";
import { parseUser } from "./middleware/parse-user.js";
import { applicationRoutes } from "./routes/applications.js";

const app = express();
const PORT = process.env.PORT || 4001;

app.use(cors());
app.use(express.json());
app.use(parseUser);

app.get("/api/visa/applications/health", (_req, res) => {
  res.json({ status: "ok", service: "visa-mgmt", port: PORT });
});

// APISIX routes /api/visa/applications/* to this service
// Strip prefix: APISIX sends the full path, Express matches from /api/visa/applications
app.use("/api/visa/applications", applicationRoutes);

app.listen(PORT, () => {
  console.log(`visa-mgmt running on port ${PORT}`);
});
