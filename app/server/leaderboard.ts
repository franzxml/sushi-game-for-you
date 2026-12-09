import "server-only";

import { randomBytes, randomUUID } from "node:crypto";
import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";
import {
  createRunState,
  getRunResult,
  RULES_VERSION,
  stepRun,
  type RunState,
} from "../gamePhysics";
import type { LeaderboardEntry, RunAck, RunTicket } from "../runContract";
import { ApiError } from "./api";

type RunRow = {
  rules_version: number;
  next_tick: string;
  state: RunState | null;
  height_m: string;
  time_to_peak_ms: string;
  duration_ms: string;
};

type ScoreRow = {
  player_name: string;
  height_m: string;
  time_to_peak_ms: string;
};

let pool: Pool | undefined;

function database() {
  if (pool) return pool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new ApiError(503, "Papan peringkat sedang tidak tersedia.");
  const url = new URL(connectionString);
  if (url.searchParams.get("sslmode") === "require") url.searchParams.set("sslmode", "verify-full");

  pool = new Pool({
    connectionString: url.toString(),
    max: 5,
    idleTimeoutMillis: 5000,
    connectionTimeoutMillis: 4500,
    statement_timeout: 5000,
  });
  pool.on("error", (error: Error) => {
    console.error("Koneksi PostgreSQL terputus.", error.name);
  });
  if (process.env.VERCEL === "1") attachDatabasePool(pool);
  return pool;
}

export async function startRankedRun(name: string, key: string): Promise<RunTicket> {
  const runId = randomUUID();
  const seed = randomBytes(4).readUInt32BE();
  const state = createRunState(seed);

  await database().query(
    `WITH old_runs AS (
       SELECT id FROM sushi_runs
       WHERE updated_at < CURRENT_TIMESTAMP - INTERVAL '1 day'
       ORDER BY updated_at
       LIMIT 100
       FOR UPDATE SKIP LOCKED
     ), removed AS (
       DELETE FROM sushi_runs USING old_runs WHERE sushi_runs.id = old_runs.id
     )
     INSERT INTO sushi_runs (id, player_name, name_key, seed, rules_version, state)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [runId, name, key, seed, RULES_VERSION, JSON.stringify(state)],
  );

  return { runId, seed, rulesVersion: RULES_VERSION };
}

function acknowledge(row: RunRow): RunAck {
  const nextTick = Number(row.next_tick);
  if (row.state !== null) return { nextTick };
  return {
    nextTick,
    result: {
      heightM: Number(row.height_m),
      timeToPeakMs: Number(row.time_to_peak_ms),
      durationMs: Number(row.duration_ms),
    },
  };
}

export async function submitInputs(id: string, startTick: number, inputs: number[]): Promise<RunAck> {
  const client = await database().connect();
  let discardClient = false;
  try {
    await client.query("BEGIN");
    const { rows: [run] } = await client.query<RunRow>(
      `SELECT rules_version, next_tick, state, height_m, time_to_peak_ms, duration_ms
       FROM sushi_runs WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!run) throw new ApiError(404, "Percobaan tidak ditemukan.");

    const nextTick = Number(run.next_tick);
    const endTick = startTick + inputs.length;
    if (endTick <= nextTick) {
      await client.query("COMMIT");
      return acknowledge(run);
    }
    if (run.rules_version !== RULES_VERSION) {
      throw new ApiError(409, "Aturan permainan telah diperbarui. Mulai percobaan baru.");
    }
    if (run.state === null || startTick !== nextTick) {
      throw new ApiError(409, "Urutan input percobaan tidak sesuai.", nextTick);
    }

    let state = run.state;
    for (const input of inputs) {
      if (state.lives === 0) throw new ApiError(400, "Ada input setelah percobaan selesai.");
      state = stepRun(state, input);
    }

    if (state.lives > 0) {
      await client.query(
        "UPDATE sushi_runs SET next_tick = $2, state = $3, updated_at = CURRENT_TIMESTAMP WHERE id = $1",
        [id, state.tick, JSON.stringify(state)],
      );
      await client.query("COMMIT");
      return { nextTick: state.tick };
    }

    const result = getRunResult(state);
    await client.query(
      `WITH finished AS (
         UPDATE sushi_runs
         SET next_tick = $2, state = NULL, height_m = $3, time_to_peak_ms = $4,
             duration_ms = $5, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
         RETURNING player_name, name_key, height_m, time_to_peak_ms, updated_at
       )
       INSERT INTO sushi_leaderboard (name_key, player_name, height_m, time_to_peak_ms, recorded_at)
       SELECT name_key, player_name, height_m, time_to_peak_ms, updated_at FROM finished
       ON CONFLICT (name_key) DO UPDATE SET
         player_name = EXCLUDED.player_name,
         height_m = EXCLUDED.height_m,
         time_to_peak_ms = EXCLUDED.time_to_peak_ms,
         recorded_at = EXCLUDED.recorded_at
       WHERE EXCLUDED.height_m > sushi_leaderboard.height_m OR (
         EXCLUDED.height_m = sushi_leaderboard.height_m AND
         EXCLUDED.time_to_peak_ms < sushi_leaderboard.time_to_peak_ms
       )`,
      [id, state.tick, result.heightM, result.timeToPeakMs, result.durationMs],
    );
    await client.query("COMMIT");
    return { nextTick: state.tick, result };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discardClient = true;
    }
    throw error;
  } finally {
    client.release(discardClient);
  }
}

export async function getLeaderboard(): Promise<LeaderboardEntry[]> {
  const { rows } = await database().query<ScoreRow>(
    `SELECT player_name, height_m, time_to_peak_ms FROM sushi_leaderboard
     ORDER BY height_m DESC, time_to_peak_ms, recorded_at, name_key
     LIMIT 10`,
  );
  return rows.map((row, index) => ({
    rank: index + 1,
    name: row.player_name,
    heightM: Number(row.height_m),
    timeToPeakMs: Number(row.time_to_peak_ms),
  }));
}
