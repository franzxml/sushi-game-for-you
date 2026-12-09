import { NAME_ERROR, validateName } from "../../runContract";
import { ApiError, apiError, json, readObject } from "../../server/api";
import { startRankedRun } from "../../server/leaderboard";

export async function POST(request: Request) {
  try {
    const body = await readObject(request);
    const player = validateName(body.name);
    if (!player) throw new ApiError(400, NAME_ERROR);
    return json(await startRankedRun(player.name, player.key), 201);
  } catch (error) {
    return apiError(error);
  }
}
