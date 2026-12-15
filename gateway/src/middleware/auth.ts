import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { AuthenticatedUser } from "../types";

const DEV_FALLBACK_SECRET = "shieldgate-dev-jwt-secret-change-in-production";

export function getJwtSecret(): string {
  return process.env.JWT_SECRET?.trim() || DEV_FALLBACK_SECRET;
}

export interface JwtClaims {
  userId: string;
  email: string;
  name: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

export function signAuthToken(user: AuthenticatedUser): string {
  const payload: JwtClaims = {
    userId: user.id,
    email: user.email,
    name: user.name,
  };
  return jwt.sign(payload, getJwtSecret(), { expiresIn: "7d" });
}

export function verifyAuthToken(token: string): AuthenticatedUser | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as JwtClaims;
    if (!decoded || typeof decoded.userId !== "string") {
      return null;
    }
    return {
      id: decoded.userId,
      email: decoded.email,
      name: decoded.name,
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.header("authorization");
  if (!authHeader) {
    return null;
  }
  const [scheme, token] = authHeader.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) {
    return null;
  }
  return token.trim();
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: "Missing Bearer authorization token" });
    return;
  }

  const user = verifyAuthToken(token);
  if (!user) {
    res.status(401).json({ error: "Invalid or expired authorization token" });
    return;
  }

  req.user = user;
  next();
}
