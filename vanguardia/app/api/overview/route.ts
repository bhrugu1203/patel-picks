import { computeAll } from "@/lib/metrics";

export async function GET() {
  const { kpis, snapshots, metrics } = computeAll();
  return Response.json({ kpis, snapshots, metrics });
}
