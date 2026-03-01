import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/require-role.js";
import * as store from "../store/documents.js";

export const documentRoutes = Router();

// GET /documents/me — return user identity from APISIX headers
documentRoutes.get("/me", requireAuth, (req, res) => {
  res.json({
    id: req.user!.id,
    email: req.user!.email,
    realmRoles: req.user!.realmRoles,
    clientRoles: req.user!.clientRoles,
    organizationId: req.user!.organizationId || null,
  });
});

// POST /documents — upload a document (simulated)
documentRoutes.post(
  "/",
  requireAuth,
  (req, res) => {
    const { fileName, fileType, fileSize, applicationId } = req.body;
    if (!fileName || !fileType) {
      res.status(400).json({ error: "fileName and fileType are required" });
      return;
    }
    if (!req.user!.organizationId) {
      res.status(400).json({ error: "User has no organization" });
      return;
    }
    const doc = store.createDocument(
      req.user!.id,
      req.user!.email,
      req.user!.organizationId,
      fileName,
      fileType,
      fileSize || 0,
      applicationId,
    );
    res.status(201).json(doc);
  },
);

// GET /documents — list documents (org-scoped)
documentRoutes.get("/", requireAuth, (req, res) => {
  if (!req.user!.organizationId) {
    res.json([]);
    return;
  }
  const roles = req.user!.clientRoles;
  const canViewAll =
    roles.includes("view_applications") ||
    roles.includes("manage_all");

  if (canViewAll) {
    res.json(store.findByOrg(req.user!.organizationId));
  } else {
    res.json(store.findByOrgAndUser(req.user!.organizationId, req.user!.id));
  }
});

// GET /documents/:id — get one document
documentRoutes.get("/:id", requireAuth, (req, res) => {
  const doc = store.findById(req.params.id as string);
  if (!doc || doc.organizationId !== req.user!.organizationId) {
    res.status(404).json({ error: "Document not found" });
    return;
  }
  res.json(doc);
});

// PUT /documents/:id/verify — mark document as verified
documentRoutes.put(
  "/:id/verify",
  requireAuth,
  requireRole("process_visa", "manage_all"),
  (req, res) => {
    const doc = store.findById(req.params.id as string);
    if (!doc || doc.organizationId !== req.user!.organizationId) {
      res.status(404).json({ error: "Document not found" });
      return;
    }
    if (doc.status !== "uploaded") {
      res.status(400).json({ error: `Cannot verify document in '${doc.status}' status` });
      return;
    }
    const updated = store.updateStatus(doc.id, "verified");
    res.json(updated);
  },
);

// PUT /documents/:id/reject — mark document as rejected
documentRoutes.put(
  "/:id/reject",
  requireAuth,
  requireRole("process_visa", "manage_all"),
  (req, res) => {
    const doc = store.findById(req.params.id as string);
    if (!doc || doc.organizationId !== req.user!.organizationId) {
      res.status(404).json({ error: "Document not found" });
      return;
    }
    if (doc.status !== "uploaded") {
      res.status(400).json({ error: `Cannot reject document in '${doc.status}' status` });
      return;
    }
    const updated = store.updateStatus(doc.id, "rejected");
    res.json(updated);
  },
);

// DELETE /documents/:id — delete own document
documentRoutes.delete(
  "/:id",
  requireAuth,
  (req, res) => {
    const doc = store.findById(req.params.id as string);
    if (!doc || doc.organizationId !== req.user!.organizationId) {
      res.status(404).json({ error: "Document not found" });
      return;
    }
    const isOwner = doc.userId === req.user!.id;
    const isAdmin = req.user!.clientRoles.includes("manage_all");
    if (!isOwner && !isAdmin) {
      res.status(403).json({ error: "Can only delete your own documents" });
      return;
    }
    store.deleteDocument(doc.id);
    res.status(204).send();
  },
);
