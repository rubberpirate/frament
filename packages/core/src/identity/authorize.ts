import { AppError } from "../errors.ts";
import type { OrgRole } from "./auth.ts";

export const ACTIONS = [
  "chat:public",
  "chat:internal",
  "conversations:read",
  "leads:read",
  "metrics:read",
  "evals:read",
  "evals:run",
  "agents:write",
  "releases:manage",
  "knowledge:manage",
  "org:manage",
] as const;
export type Action = (typeof ACTIONS)[number];

/** Scopes an API key may carry. Publishing and org administration always need a human admin. */
export const SERVICE_SCOPES = [
  "chat:public",
  "chat:internal",
  "conversations:read",
  "leads:read",
  "evals:read",
  "evals:run",
] as const satisfies readonly Action[];
export type ServiceScope = (typeof SERVICE_SCOPES)[number];

export type Principal =
  | { kind: "user"; userId: string; orgId: string; role: OrgRole }
  | { kind: "visitor"; visitorId: string; orgId: string }
  | { kind: "service"; apiKeyId: string; orgId: string; scopes: readonly ServiceScope[] };

export type RequestContext = { principal: Principal; requestId: string };

const ANALYST: readonly Action[] = [
  "chat:public",
  "chat:internal",
  "conversations:read",
  "leads:read",
  "metrics:read",
  "evals:read",
  "evals:run",
];

function allowed(principal: Principal, action: Action): boolean {
  switch (principal.kind) {
    case "user":
      return principal.role === "analyst" ? ANALYST.includes(action) : true;
    case "visitor":
      return action === "chat:public";
    case "service":
      return (principal.scopes as readonly Action[]).includes(action);
  }
}

export function can(ctx: RequestContext, action: Action): boolean {
  return allowed(ctx.principal, action);
}

/**
 * The single server-side permission check. A resource from another org is reported as NOT_FOUND (404),
 * not FORBIDDEN, so callers can't probe which ids exist in other tenants.
 */
export function authorize(ctx: RequestContext, action: Action, resource?: { orgId: string }): void {
  if (resource && resource.orgId !== ctx.principal.orgId) {
    throw new AppError("NOT_FOUND", "Resource not found");
  }
  if (!allowed(ctx.principal, action)) {
    throw new AppError("FORBIDDEN", `Not allowed to ${action}`);
  }
}
