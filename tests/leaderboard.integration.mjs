import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { createRunState, getRunResult, INPUT, MAX_INPUT_BATCH, RULES_VERSION, stepRun } from "../app/gamePhysics.js";

const baseUrl = process.env.SUSHI_TEST_URL ?? "http://127.0.0.1:3000";
const runName = "QA-" + randomBytes(4).toString("hex");

async function api(path, method = "GET", data) {
  const response = await fetch(new URL(path, baseUrl), {
    method,
    headers: data ? { "Content-Type": "application/json" } : undefined,
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(12000),
  });
  return { status: response.status, body: await response.json() };
}

async function start(name) {
  const reply = await api("/api/runs", "POST", { name });
  assert.equal(reply.status, 201, JSON.stringify(reply.body));
  assert.equal(reply.body.rulesVersion, RULES_VERSION);
  return reply.body;
}

function replay(seed, waitSteps, jump) {
  let state = createRunState(seed);
  const inputs = [];
  while (state.lives > 0 && inputs.length < 2500) {
    let input = INPUT.right | INPUT.down;
    if (state.tick < waitSteps || (jump && state.tick < waitSteps + 65)) {
      input = jump && state.tick === waitSteps ? INPUT.jump : 0;
    }
    inputs.push(input);
    state = stepRun(state, input);
  }
  assert.equal(state.lives, 0);
  return { inputs, result: getRunResult(state) };
}

function send(ticket, startTick, inputs) {
  return api("/api/runs/" + ticket.runId, "PUT", { startTick, inputs });
}

async function sendBeforeFinish(ticket, inputs) {
  let startTick = 0;
  while (startTick + MAX_INPUT_BATCH < inputs.length) {
    const reply = await send(ticket, startTick, inputs.slice(startTick, startTick + MAX_INPUT_BATCH));
    assert.deepEqual(reply, { status: 200, body: { nextTick: startTick + MAX_INPUT_BATCH } });
    startTick += MAX_INPUT_BATCH;
  }
  return { startTick, inputs: inputs.slice(startTick) };
}

test("ranked API refuses invalid names, fake input and missing chunks", async () => {
  for (const name of [" ", "a", "<script>", "x".repeat(25)]) {
    const reply = await api("/api/runs", "POST", { name });
    assert.equal(reply.status, 400);
  }
  const ticket = await start(runName + "-Input");
  assert.equal((await send(ticket, 0, [16])).status, 400);
  assert.equal((await send(ticket, 0, Array(MAX_INPUT_BATCH + 1).fill(0))).status, 400);
  const gap = await send(ticket, 1, [0]);
  assert.equal(gap.status, 409);
  assert.equal(gap.body.nextTick, 0);
  assert.deepEqual(await send(ticket, 0, [0]), { status: 200, body: { nextTick: 1 } });
  assert.deepEqual(await send(ticket, 0, [0]), { status: 200, body: { nextTick: 1 } });
});

test("concurrent final batches keep the fastest verified score for a normalized name", async () => {
  const [slow, fast, lower] = await Promise.all([
    start(runName.toUpperCase()), start(" " + runName + " "), start(runName + "-Low"),
  ]);
  const slower = replay(slow.seed, MAX_INPUT_BATCH + 25, true);
  const quicker = replay(fast.seed, 0, true);
  const below = replay(lower.seed, 0, false);
  assert.equal(slower.result.heightM, quicker.result.heightM);
  assert.ok(slower.result.timeToPeakMs > quicker.result.timeToPeakMs);
  assert.ok(quicker.result.heightM > below.result.heightM);

  const previous = await sendBeforeFinish(slow, slower.inputs);
  const [slowAck, fastAck, lowerAck] = await Promise.all([
    send(slow, previous.startTick, previous.inputs),
    send(fast, 0, quicker.inputs),
    send(lower, 0, below.inputs),
  ]);
  assert.deepEqual(slowAck, { status: 200, body: { nextTick: slower.inputs.length, result: slower.result } });
  assert.deepEqual(fastAck, { status: 200, body: { nextTick: quicker.inputs.length, result: quicker.result } });
  assert.deepEqual(lowerAck, { status: 200, body: { nextTick: below.inputs.length, result: below.result } });
  assert.deepEqual(await send(fast, 0, quicker.inputs), fastAck);
  assert.equal((await send(fast, quicker.inputs.length, [0])).status, 409);

  const board = await api("/api/leaderboard");
  assert.equal(board.status, 200);
  const entries = board.body.entries;
  const scoresForName = entries.filter((entry) => entry.name.toLowerCase() === runName.toLowerCase());
  assert.equal(scoresForName.length, 1);
  assert.equal(scoresForName[0].name, runName);
  assert.equal(scoresForName[0].heightM, quicker.result.heightM);
  assert.equal(scoresForName[0].timeToPeakMs, quicker.result.timeToPeakMs);
  const lowerEntry = entries.find((entry) => entry.name === runName + "-Low");
  assert.ok(scoresForName[0].rank < lowerEntry.rank);
  assert.ok(entries.length <= 10);
});
