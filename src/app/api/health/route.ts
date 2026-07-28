import { NextResponse } from "next/server";
import { getDb } from "@/server/db/mongo";
import { envProblems } from "@/server/config/env";

export const dynamic = "force-dynamic";

// Liveness/readiness probe for uptime monitors, load balancers and container
// orchestrators — the endpoint every production deployment is expected to have.
//
// Deliberately unauthenticated, and therefore deliberately uninformative: it
// answers "is this instance able to serve requests" and nothing more. No
// version, no hostname, no configuration state, no error strings — an
// unauthenticated endpoint is not the place to describe your infrastructure.
export async function GET() {
  const problems = envProblems();
  if (problems.length > 0) {
    // Misconfigured: report unhealthy, but do not say what is wrong publicly.
    // The specifics are printed to the server log at startup instead.
    return NextResponse.json({ status: "unhealthy" }, { status: 503 });
  }

  try {
    const db = await getDb();
    await db.command({ ping: 1 });
    return NextResponse.json(
      { status: "ok" },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch {
    return NextResponse.json({ status: "unhealthy" }, { status: 503 });
  }
}
