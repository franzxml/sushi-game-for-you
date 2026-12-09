import { MAX_INPUT_BATCH } from "../../../gamePhysics";
import { ApiError, apiError, json, readObject } from "../../../server/api";
import { submitInputs } from "../../../server/leaderboard";

const RUN_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!RUN_ID.test(id)) throw new ApiError(404, "Percobaan tidak ditemukan.");

    const { startTick, inputs } = await readObject(request);
    if (
      typeof startTick !== "number" || !Number.isSafeInteger(startTick) ||
      startTick < 0 || startTick > Number.MAX_SAFE_INTEGER - MAX_INPUT_BATCH ||
      !Array.isArray(inputs) || inputs.length < 1 || inputs.length > MAX_INPUT_BATCH ||
      !inputs.every((input) => Number.isInteger(input) && input >= 0 && input <= 15)
    ) {
      throw new ApiError(400, "Input percobaan tidak valid.");
    }

    return json(await submitInputs(id, startTick, inputs));
  } catch (error) {
    return apiError(error);
  }
}
