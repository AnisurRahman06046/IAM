import { v4 as uuidv4 } from "uuid";
import type { Document } from "../types.js";

const store = new Map<string, Document>();

export function createDocument(
  userId: string,
  userEmail: string,
  organizationId: string,
  fileName: string,
  fileType: string,
  fileSize: number,
  applicationId?: string,
): Document {
  const now = new Date().toISOString();
  const doc: Document = {
    id: uuidv4(),
    userId,
    userEmail,
    organizationId,
    applicationId,
    fileName,
    fileType,
    fileSize,
    status: "uploaded",
    createdAt: now,
    updatedAt: now,
  };
  store.set(doc.id, doc);
  return doc;
}

export function findByOrg(organizationId: string): Document[] {
  return [...store.values()].filter((d) => d.organizationId === organizationId);
}

export function findByOrgAndUser(organizationId: string, userId: string): Document[] {
  return [...store.values()].filter(
    (d) => d.organizationId === organizationId && d.userId === userId,
  );
}

export function findById(id: string): Document | undefined {
  return store.get(id);
}

export function updateStatus(
  id: string,
  status: Document["status"],
): Document | undefined {
  const doc = store.get(id);
  if (!doc) return undefined;
  doc.status = status;
  doc.updatedAt = new Date().toISOString();
  return doc;
}

export function deleteDocument(id: string): boolean {
  return store.delete(id);
}
