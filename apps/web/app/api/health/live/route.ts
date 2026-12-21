// Liveness only: answers "is the process up?" and must not touch the DB, so a DB outage
// doesn't get the container restarted. Dependency checks belong in /api/health/ready.
export function GET() {
  return Response.json({ status: "ok" });
}
