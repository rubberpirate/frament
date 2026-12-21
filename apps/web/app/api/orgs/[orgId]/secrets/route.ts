import { authorize, importMasterKey, secretsRepo } from "@repo/core";
import { z } from "zod";
import { parseBody, requireContext, route } from "@/lib/api";
import { server } from "@/lib/server";

type Params = { params: Promise<{ orgId: string }> };

const SetSecret = z.object({
  name: z.string().regex(/^[a-z][a-z0-9_]{1,63}$/, "lowercase letters, digits and _ (2-64 chars)"),
  value: z.string().min(1).max(4096),
});

const key = importMasterKey(server.env.SECRETS_MASTER_KEY);

export const GET = route(async (req, { params }: Params) => {
  const ctx = await requireContext(req);
  authorize(ctx, "org:manage", { orgId: (await params).orgId });
  return Response.json({ names: await secretsRepo(server.db, ctx, await key).listNames() });
});

// Write-only: the value is never returned by any endpoint.
export const PUT = route(async (req, { params }: Params) => {
  const ctx = await requireContext(req);
  authorize(ctx, "org:manage", { orgId: (await params).orgId });
  const body = await parseBody(req, SetSecret);
  await secretsRepo(server.db, ctx, await key).set(body.name, body.value);
  return new Response(null, { status: 204 });
});
