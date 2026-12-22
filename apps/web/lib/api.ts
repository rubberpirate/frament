import {
  AppError,
  type ErrorCode,
  isAppError,
  logger,
  type RequestContext,
  resolvePrincipal,
} from "@repo/core";
import type { z } from "zod";
import { server } from "./server";

const STATUS: Record<ErrorCode, number> = {
  CONFIG_INVALID: 500,
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INVALID_MODEL_OUTPUT: 502,
  RATE_LIMITED: 429,
};

export async function requireContext(req: Request): Promise<RequestContext> {
  const principal = await resolvePrincipal(server.auth, server.db, req.headers);
  if (!principal) throw new AppError("UNAUTHENTICATED", "Sign in or provide an API key");
  return { principal, requestId: crypto.randomUUID() };
}

export async function parseBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const result = schema.safeParse(await req.json().catch(() => null));
  if (!result.success) {
    const issues = result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    throw new AppError("VALIDATION_FAILED", "Invalid request body", { details: issues });
  }
  return result.data;
}

/** Wraps a route handler so AppErrors become JSON with a stable code; anything else is a 500 without details. */
export function route<A extends unknown[]>(fn: (req: Request, ...args: A) => Promise<Response>) {
  return async (req: Request, ...args: A): Promise<Response> => {
    try {
      return await fn(req, ...args);
    } catch (error) {
      if (isAppError(error)) {
        const { code, message, details } = error;
        return Response.json({ error: { code, message, details } }, { status: STATUS[code] });
      }
      logger.error({ err: error instanceof Error ? error.message : "unknown" }, "unhandled route error");
      return Response.json({ error: { code: "INTERNAL", message: "Internal error" } }, { status: 500 });
    }
  };
}
