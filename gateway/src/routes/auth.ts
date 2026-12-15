import bcrypt from "bcrypt";
import { Prisma } from "@prisma/client";
import { Request, Response, Router } from "express";
import { prisma } from "../db";
import {
  AuthenticatedRequest,
  requireAuth,
  signAuthToken,
} from "../middleware/auth";

const BCRYPT_ROUNDS = 10;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createAuthRouter(): Router {
  const router = Router();

  router.post("/register", async (req: Request, res: Response) => {
    const { email, password, name } = req.body as {
      email?: unknown;
      password?: unknown;
      name?: unknown;
    };

    if (typeof name !== "string" || name.trim().length < 2) {
      res.status(400).json({ error: "Name must be at least 2 characters" });
      return;
    }

    if (typeof email !== "string" || !EMAIL_REGEX.test(email.trim().toLowerCase())) {
      res.status(400).json({ error: "Please provide a valid email address" });
      return;
    }

    if (typeof password !== "string" || password.length < 6) {
      res.status(400).json({ error: "Password must be at least 6 characters" });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim();

    try {
      const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
      const user = await prisma.user.create({
        data: {
          email: normalizedEmail,
          name: trimmedName,
          passwordHash,
        },
        select: {
          id: true,
          email: true,
          name: true,
          createdAt: true,
        },
      });

      const token = signAuthToken({
        id: user.id,
        email: user.email,
        name: user.name,
      });

      res.status(201).json({ token, user });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        res.status(409).json({ error: "An account with this email already exists" });
        return;
      }
      console.error("[auth] Failed to register user:", err);
      res.status(500).json({ error: "Failed to register user" });
    }
  });

  router.post("/login", async (req: Request, res: Response) => {
    const { email, password } = req.body as {
      email?: unknown;
      password?: unknown;
    };

    if (typeof email !== "string" || typeof password !== "string") {
      res.status(400).json({ error: "Email and password are required" });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();

    try {
      const user = await prisma.user.findUnique({
        where: { email: normalizedEmail },
      });

      if (!user) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
      }

      const validPassword = await bcrypt.compare(password, user.passwordHash);
      if (!validPassword) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
      }

      const token = signAuthToken({
        id: user.id,
        email: user.email,
        name: user.name,
      });

      res.json({
        token,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          createdAt: user.createdAt,
        },
      });
    } catch (err) {
      console.error("[auth] Failed to log in user:", err);
      res.status(500).json({ error: "Failed to log in" });
    }
  });

  router.get("/me", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    try {
      const user = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: {
          id: true,
          email: true,
          name: true,
          createdAt: true,
        },
      });

      if (!user) {
        res.status(401).json({ error: "User account no longer exists" });
        return;
      }

      res.json({ user });
    } catch (err) {
      console.error("[auth] Failed to fetch current user:", err);
      res.status(500).json({ error: "Failed to fetch profile" });
    }
  });

  return router;
}
