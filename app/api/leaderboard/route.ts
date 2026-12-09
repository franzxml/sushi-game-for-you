import { apiError, json } from "../../server/api";
import { getLeaderboard } from "../../server/leaderboard";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return json({ entries: await getLeaderboard() });
  } catch (error) {
    return apiError(error);
  }
}
