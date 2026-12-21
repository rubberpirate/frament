import { describe, expect, test } from "bun:test";
import { ACTIONS, type Action, authorize, can, type Principal } from "./authorize.ts";

const ctx = (principal: Principal) => ({ principal, requestId: "req-1" });
const owner = ctx({ kind: "user", userId: "u1", orgId: "org-a", role: "owner" });
const admin = ctx({ kind: "user", userId: "u2", orgId: "org-a", role: "admin" });
const analyst = ctx({ kind: "user", userId: "u3", orgId: "org-a", role: "analyst" });
const visitor = ctx({ kind: "visitor", visitorId: "v1", orgId: "org-a" });
const service = ctx({
  kind: "service",
  apiKeyId: "k1",
  orgId: "org-a",
  scopes: ["chat:public", "leads:read"],
});

const allowedActions = (c: ReturnType<typeof ctx>) => ACTIONS.filter((a) => can(c, a));

describe("permission matrix", () => {
  test("owner and admin can do everything", () => {
    expect(allowedActions(owner)).toEqual([...ACTIONS]);
    expect(allowedActions(admin)).toEqual([...ACTIONS]);
  });

  test("analyst is read-only plus chat and running evals", () => {
    expect(allowedActions(analyst)).toEqual([
      "chat:public",
      "chat:internal",
      "conversations:read",
      "leads:read",
      "metrics:read",
      "evals:read",
      "evals:run",
    ]);
  });

  test("visitor can only chat with public agents", () => {
    expect(allowedActions(visitor)).toEqual(["chat:public"]);
  });

  test("service is limited to its scopes", () => {
    expect(allowedActions(service)).toEqual(["chat:public", "leads:read"]);
  });
});

describe("authorize", () => {
  test("passes for an allowed action on a same-org resource", () => {
    expect(() => authorize(admin, "agents:write", { orgId: "org-a" })).not.toThrow();
  });

  test.each<[string, ReturnType<typeof ctx>, Action]>([
    ["analyst publishing", analyst, "releases:manage"],
    ["analyst editing agents", analyst, "agents:write"],
    ["visitor reading leads", visitor, "leads:read"],
    ["visitor using an internal agent", visitor, "chat:internal"],
    ["service publishing", service, "releases:manage"],
  ])("FORBIDDEN: %s", (_, c, action) => {
    expect(() => authorize(c, action)).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
  });

  test("a resource from another org is NOT_FOUND, even for the owner", () => {
    expect(() => authorize(owner, "leads:read", { orgId: "org-b" })).toThrow(
      expect.objectContaining({ code: "NOT_FOUND" }),
    );
  });

  test("cross-org check wins over the permission check, so nothing leaks about other tenants", () => {
    expect(() => authorize(visitor, "leads:read", { orgId: "org-b" })).toThrow(
      expect.objectContaining({ code: "NOT_FOUND" }),
    );
  });
});
