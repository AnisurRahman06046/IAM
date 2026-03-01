import type { Request, Response, NextFunction } from "express";

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  next();
}

export function requireRole(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    const hasRole = roles.some((role) => req.user!.clientRoles.includes(role));
    if (!hasRole) {
      res.status(403).json({
        error: "Insufficient permissions",
        required: roles,
        actual: req.user.clientRoles,
      });
      return;
    }
    next();
  };
}
