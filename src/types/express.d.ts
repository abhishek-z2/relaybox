import type { auth } from "../lib/auth.js";

declare global {
  namespace Express {
    interface Request {
      auth?: {
        apiKeyId: string;
        ownerId: string;
      };
      session?: typeof auth.$Infer.Session;
      workspace?: {
        id: string;
        membershipId: string;
        role: string;
      };
    }
  }
}

export {};
