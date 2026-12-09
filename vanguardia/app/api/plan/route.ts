import { getAllSettings, listSnapshots, listTransactions } from "@/lib/db";
import { buildBaseline } from "@/lib/planner/baseline";

/** The household baseline every planning engine starts from, plus the settings they read. */
export async function GET() {
  const settings = getAllSettings();
  const snaps = listSnapshots();
  const baseline = buildBaseline(listTransactions(), snaps[snaps.length - 1], settings);
  return Response.json({ baseline, advisor: settings.advisor, goals: settings.goals.goals, paycheck: settings.paycheck });
}
