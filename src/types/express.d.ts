declare global {
  namespace Express {
    interface Request {
      auth?: {
        apiKeyId: string;
        ownerId: string;
      };
    }
  }
}

export {};
