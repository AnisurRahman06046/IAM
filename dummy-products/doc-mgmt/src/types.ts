export interface RequestUser {
  id: string;
  email: string;
  realmRoles: string[];
  clientRoles: string[];
  organizationId?: string;
}

export interface Document {
  id: string;
  userId: string;
  userEmail: string;
  organizationId: string;
  applicationId?: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  status: "uploaded" | "verified" | "rejected";
  createdAt: string;
  updatedAt: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: RequestUser;
    }
  }
}
