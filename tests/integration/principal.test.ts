import { afterAll, beforeAll, expect, test } from "bun:test";
import { createAuth, resolvePrincipal } from "@repo/core";
import { apikey, organization, user } from "@repo/core/schema";
import { eq, inArray } from "drizzle-orm";
import { db, env } from "./helpers.ts";

const auth = createAuth({ db, secret: env.BETTER_AUTH_SECRET, baseURL: env.APP_URL });
const run = crypto.randomUUID().slice(0, 8);
const ownerEmail = `owner-${run}@test.local`;
const analystEmail = `analyst-${run}@test.local`;
const password = "test-password-123";
let orgId = "";
let ownerHeaders = new Headers();
let ownerId = "";

const cookieOf = (res: { headers: Headers }) =>
  new Headers({
    cookie: res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  });

beforeAll(async () => {
  const owner = await auth.api.signUpEmail({
    body: { email: ownerEmail, password, name: "Owner" },
    returnHeaders: true,
  });
  ownerHeaders = cookieOf(owner);
  ownerId = owner.response.user.id;
  const org = await auth.api.createOrganization({
    body: { name: `Org ${run}`, slug: `org-${run}` },
    headers: ownerHeaders,
  });
  orgId = org?.id ?? "";

  const analyst = await auth.api.signUpEmail({ body: { email: analystEmail, password, name: "Analyst" } });
  await auth.api.addMember({ body: { userId: analyst.user.id, role: "analyst", organizationId: orgId } });
});

afterAll(async () => {
  await db.delete(apikey).where(eq(apikey.referenceId, orgId));
  await db.delete(organization).where(inArray(organization.id, [orgId]));
  await db.delete(user).where(inArray(user.email, [ownerEmail, analystEmail]));
});

test("session cookie resolves to a user principal with the creator's owner role", async () => {
  const res = await auth.api.signInEmail({ body: { email: ownerEmail, password }, returnHeaders: true });
  expect(await resolvePrincipal(auth, db, cookieOf(res))).toMatchObject({
    kind: "user",
    orgId,
    role: "owner",
  });
});

test("a fresh sign-in lands in the user's org with their role (analyst)", async () => {
  const res = await auth.api.signInEmail({ body: { email: analystEmail, password }, returnHeaders: true });
  expect(await resolvePrincipal(auth, db, cookieOf(res))).toMatchObject({
    kind: "user",
    orgId,
    role: "analyst",
  });
});

test("an org API key (created by an admin) resolves to a service principal limited to its scopes", async () => {
  const created = await auth.api.createApiKey({
    body: {
      organizationId: orgId,
      userId: ownerId,
      name: "ci",
      permissions: { scopes: ["evals:run", "leads:read"] },
    },
  });
  const principal = await resolvePrincipal(auth, db, new Headers({ "x-api-key": created.key }));
  expect(principal).toEqual({
    kind: "service",
    apiKeyId: created.id,
    orgId,
    scopes: ["evals:run", "leads:read"],
  });
});

test("an invalid API key or no credentials resolves to nobody", async () => {
  expect(await resolvePrincipal(auth, db, new Headers({ "x-api-key": "not-a-real-key" }))).toBeNull();
  expect(await resolvePrincipal(auth, db, new Headers())).toBeNull();
});
