import { leadsRepo } from "@repo/capabilities";
import { AppError, authorize } from "@repo/core";
import { server } from "@/lib/server";
import { getAdminSession } from "@/lib/session";

export default async function LeadDetail({ params }: { params: Promise<{ id: string }> }) {
  const { principal } = await getAdminSession();
  const ctx = { principal, requestId: "page" };
  authorize(ctx, "leads:read");
  const { id } = await params;
  const lead = await leadsRepo(server.db, ctx).get(id);
  if (!lead) throw new AppError("NOT_FOUND", "Lead not found");
  return (
    <>
      <p className="kicker">Agent Foundation · Leads</p>
      <h1>{lead.name}</h1>
      <p>Email: {lead.email}</p>
      <p>Company: {lead.company ?? "—"}</p>
      <p>Designation: {lead.designation ?? "—"}</p>
      <p>Industry: {lead.industry ?? "—"}</p>
      <p>Product interest: {lead.productInterest?.join(", ") ?? "—"}</p>
      <p>Business problem: {lead.businessProblem ?? "—"}</p>
      <p>Timeline: {lead.timeline ?? "—"}</p>
      <p>Commercial intent: {lead.commercialIntent ?? "—"}</p>
      <p>Summary: {lead.summary ?? "—"}</p>
      <p>Next action: {lead.nextAction ?? "—"}</p>
      <h2>Consent proof</h2>
      <pre>{JSON.stringify(lead.consent, null, 2)}</pre>
      <p>Source conversation: {lead.sourceConversationId ?? "—"}</p>
    </>
  );
}
