import assert from "node:assert/strict";
import test from "node:test";
import {
  CHILI_SIZE,
  createInitialCamera,
  createInitialPlayer,
  createRunState,
  getLevelRow,
  getRunResult,
  getSpikePhase,
  getVisibleRows,
  hasPlayerFallen,
  INPUT,
  MAX_INPUT_BATCH,
  PHYSICS,
  PLAYER,
  stepCamera,
  stepPlayer,
  stepRun,
  TICKS_PER_SECOND,
  VIEWPORT,
  WORLD,
} from "../app/gamePhysics.js";

const dt = 1 / TICKS_PER_SECOND;
const idle = { left: false, right: false, down: false };

test("a grounded player jumps, while an airborne player cannot double-jump", () => {
  const player = createInitialPlayer();
  const lifted = stepPlayer(player, idle, true, dt, []);
  assert.ok(lifted.velocityY < 0);
  assert.ok(lifted.y < player.y);
  assert.equal(lifted.isGrounded, false);
  assert.deepEqual(stepPlayer(lifted, idle, true, dt, []), stepPlayer(lifted, idle, false, dt, []));
});

test("horizontal input clamps against both walls, and opposite inputs cancel", () => {
  const player = createInitialPlayer();
  assert.equal(stepPlayer({ ...player, x: 1 }, { ...idle, left: true }, false, dt, []).x, 0);
  assert.equal(
    stepPlayer({ ...player, x: WORLD.width - PLAYER.width - 1 }, { ...idle, right: true }, false, dt, []).x,
    WORLD.width - PLAYER.width,
  );
  assert.equal(stepPlayer(player, { left: true, right: true, down: false }, false, dt, []).x, player.x);
});

test("fast fall affects descent and keeps the upward part of a jump intact", () => {
  const falling = { ...createInitialPlayer(), isGrounded: false, velocityY: 140 };
  assert.ok(stepPlayer(falling, { ...idle, down: true }, false, dt, []).y > stepPlayer(falling, idle, false, dt, []).y);
  const rising = { ...falling, velocityY: -400 };
  assert.deepEqual(stepPlayer(rising, { ...idle, down: true }, false, dt, []), stepPlayer(rising, idle, false, dt, []));
});

test("crossing a one-way platform downward snaps the player onto it", () => {
  const floor = { x: 0, y: 0, width: 1000, height: 20 };
  const player = { ...createInitialPlayer(), y: -PLAYER.height - 10, velocityY: 690, isGrounded: false };
  const next = stepPlayer(player, idle, false, dt, [floor]);
  assert.equal(next.isGrounded, true);
  assert.equal(next.y, -PLAYER.height);
  assert.equal(next.velocityY, 0);
});

function safeSpan(row) {
  if (!row.spikes) return row;
  if (row.spikes.x - row.x < row.width / 2) {
    const x = row.spikes.x + row.spikes.width;
    return { ...row, x, width: row.x + row.width - x };
  }
  return { ...row, width: row.spikes.x - row.x };
}

function canReach(lower, upper) {
  const from = safeSpan(lower);
  const to = safeSpan(upper);
  const moveRight = from.x + from.width / 2 < to.x + to.width / 2;
  let player = {
    ...createInitialPlayer(),
    x: moveRight ? from.x + from.width - PLAYER.width : from.x,
    y: from.y - PLAYER.height,
  };

  for (let tick = 0; tick < TICKS_PER_SECOND; tick++) {
    const left = player.x > to.x + to.width - PLAYER.width;
    const right = player.x < to.x;
    player = stepPlayer(player, { left, right, down: false }, tick === 0, dt, [from, to]);
    if (player.isGrounded) return player.y === to.y - PLAYER.height;
  }
  return false;
}

test("seeded rows remain reachable past all difficulty tiers without boosts or stepping on spikes", () => {
  for (let seed = 1; seed <= 32; seed++) {
    let lower = getLevelRow(seed, 0);
    for (let index = 1; index <= 120; index++) {
      const upper = getLevelRow(seed, index);
      assert.ok(upper.width >= 120);
      assert.ok(lower.y - upper.y >= 100 && lower.y - upper.y <= 115);
      assert.ok(canReach(lower, upper), `seed ${seed}, row ${index}`);
      lower = upper;
    }
  }

  assert.deepEqual(getLevelRow(24, 84), getLevelRow(24, 84));
  assert.notDeepEqual(getLevelRow(24, 84), getLevelRow(25, 84));
  const highRow = getLevelRow(52, 100_000);
  const visible = getVisibleRows(52, highRow.y);
  assert.ok(visible.some((row) => row.index === highRow.index));
  assert.ok(visible.length < 14);
});

test("camera climbs without scrolling back and fall requires the full player to leave the viewport", () => {
  const first = createInitialCamera();
  const climbed = stepCamera(first, -1000);
  assert.ok(climbed < first);
  assert.equal(stepCamera(climbed, -500), climbed);
  assert.equal(hasPlayerFallen(climbed + VIEWPORT.height - 1, climbed), false);
  assert.equal(hasPlayerFallen(climbed + VIEWPORT.height, climbed), true);
});

test("sushi is picked up in the air, immediately boosts and is spent for the entire run", () => {
  let state = createRunState(18);
  state = stepRun(state, INPUT.jump);
  for (let tick = 0; tick < 60 && state.collectedRows.length === 0; tick++) state = stepRun(state, 0);
  assert.deepEqual(state.collectedRows, [0]);
  assert.equal(state.player.velocityY, -PHYSICS.sushiJumpSpeed);
  const sushi = getLevelRow(18, 0).sushi;
  const overlapsPickup = {
    ...state,
    player: { x: sushi.x, y: sushi.y, velocityX: 0, velocityY: 0, isGrounded: false },
  };
  const next = stepRun(overlapsPickup, 0);
  assert.deepEqual(next.collectedRows, [0]);
  assert.ok(next.player.velocityY > 0);
});

function standingAtSpikes(phase, lives = 3) {
  const state = createRunState(39);
  const row = getLevelRow(state.seed, 3);
  const stepsInCycle = { hidden: 20, warning: 100, active: 130 };
  const tick = 360 + stepsInCycle[phase] - row.spikes.offset;
  const player = { ...state.player, x: row.spikes.x, y: row.y - PLAYER.height };
  return {
    ...state,
    tick: tick - 1,
    lives,
    player,
    cameraY: stepCamera(state.cameraY, player.y),
    safeRow: row.index,
  };
}

test("the warning and hidden phases leave the player unharmed", () => {
  for (const phase of ["hidden", "warning"]) {
    const state = standingAtSpikes(phase);
    const { spikes } = getLevelRow(state.seed, state.safeRow);
    assert.equal(getSpikePhase(spikes, state.tick + 1), phase);
    assert.equal(stepRun(state, 0).lives, 3);
  }
});

test("spikes knock the player through the platform and an immediate fall costs no second life", () => {
  const state = standingAtSpikes("active");
  const hit = stepRun(state, 0);
  assert.equal(hit.lives, 2);
  assert.equal(hit.player.velocityY, PHYSICS.knockbackSpeed);
  assert.equal(stepRun(hit, 0).player.isGrounded, false);

  const fell = { ...hit, player: { ...hit.player, x: 0, y: hit.cameraY + VIEWPORT.height } };
  const rescued = stepRun(fell, 0);
  const row = getLevelRow(state.seed, state.safeRow);
  assert.equal(rescued.lives, 2);
  assert.equal(rescued.player.y, row.y - PLAYER.height);
  assert.equal(rescued.player.isGrounded, true);
  assert.ok(rescued.player.x + PLAYER.width <= row.spikes.x ||
    rescued.player.x >= row.spikes.x + row.spikes.width);
  assert.equal(rescued.respawns, 1);
});

function advanceRun(state, ticks, input = 0) {
  for (let index = 0; index < ticks; index++) state = stepRun(state, input);
  return state;
}

test("chili first warns at 40 meters and keeps its full lane inside either wall", () => {
  const origin = createRunState(18);
  assert.equal(stepRun({ ...origin, heightM: 39 }, 0).chili, null);

  for (const [playerX, laneX] of [[0, 0], [WORLD.width - PLAYER.width, WORLD.width - CHILI_SIZE]]) {
    const y = PLAYER.spawnY - 399;
    const warning = stepRun({
      ...origin,
      heightM: 39,
      cameraY: stepCamera(origin.cameraY, y),
      player: { ...origin.player, x: playerX, y, velocityY: -90, isGrounded: false },
    }, 0);
    assert.equal(warning.heightM, 40);
    assert.deepEqual(warning.chili, { phase: "warning", x: laneX, dropTick: warning.tick + 54 });
  }
});

test("the lane stays locked for 54 ticks and dodging preserves all lives", () => {
  const warning = stepRun({ ...createRunState(18), heightM: 40 }, 0);
  const moved = advanceRun(warning, 10, INPUT.right);
  const lastWarning = advanceRun(moved, 43);
  assert.deepEqual(lastWarning.chili, warning.chili);
  assert.ok(lastWarning.player.x >= warning.chili.x + CHILI_SIZE);
  const dropping = stepRun(lastWarning, 0);
  assert.deepEqual(dropping.chili, {
    phase: "falling", x: warning.chili.x, y: dropping.cameraY, width: CHILI_SIZE, height: CHILI_SIZE,
  });
  assert.equal(stepRun(dropping, 0).chili.y, dropping.chili.y + 15);
  const passed = advanceRun(dropping, 40);
  assert.equal(passed.chili, null);
  assert.equal(passed.lives, 3);
});

test("chili warnings repeat sooner at the higher score thresholds", () => {
  for (const [heightM, interval] of [[40, 240], [99, 240], [100, 180], [199, 180], [200, 150]]) {
    const warning = stepRun({ ...createRunState(18), heightM }, 0);
    const moved = advanceRun(warning, 10, INPUT.right);
    const beforeWarning = advanceRun(moved, interval - 11);
    assert.equal(beforeWarning.chili, null);
    const nextWarning = stepRun(beforeWarning, 0);
    assert.equal(nextWarning.tick - warning.tick, interval);
    assert.equal(nextWarning.chili.phase, "warning");
    assert.equal(nextWarning.chili.x - warning.chili.x, 60);
  }
});

test("a chili hit knocks through a platform, counts the fall once and gives time to recover", () => {
  const warning = stepRun({ ...createRunState(18), heightM: 40 }, 0);
  const lastWarning = advanceRun(warning, 53);
  assert.equal(lastWarning.lives, 3);
  assert.equal(lastWarning.chili.phase, "warning");
  let hit = lastWarning;
  for (let tick = 0; tick < 40 && hit.lives === 3; tick++) hit = stepRun(hit, 0);
  assert.equal(hit.lives, 2);
  assert.equal(hit.chili, null);
  assert.equal(hit.player.velocityY, PHYSICS.knockbackSpeed);
  assert.equal(hit.ignoredRow, 0);
  const falling = stepRun(hit, 0);
  assert.equal(falling.player.isGrounded, false);
  const recovered = advanceRun(falling, 40);
  assert.equal(recovered.respawns, 1);
  assert.equal(recovered.lives, 2);
  assert.deepEqual(recovered.player, createInitialPlayer());
  const beforeWarning = advanceRun(recovered, recovered.nextChiliTick - recovered.tick - 1);
  assert.equal(beforeWarning.chili, null);
  assert.equal(stepRun(beforeWarning, 0).chili.phase, "warning");

  const fellDuringWarning = stepRun({
    ...warning,
    player: { ...warning.player, x: 0, y: warning.cameraY + VIEWPORT.height, isGrounded: false },
  }, 0);
  assert.equal(fellDuringWarning.chili, null);
  assert.equal(fellDuringWarning.nextChiliTick, fellDuringWarning.tick + 180);
});

test("chili shares hit immunity and spikes take priority on simultaneous contact", () => {
  const state = standingAtSpikes("active");
  const chili = {
    phase: "falling", x: state.player.x, y: state.player.y - 15, width: CHILI_SIZE, height: CHILI_SIZE,
  };
  assert.equal(stepRun({ ...state, chili, invulnerableUntil: state.tick + 1 }, 0).lives, 3);
  const next = stepRun({ ...state, chili }, 0);
  assert.equal(next.lives, 2);
  assert.equal(next.chili, null);
  assert.equal(next.ignoredRow, state.safeRow);
  assert.equal(next.knockbackDirection, stepRun(state, 0).knockbackDirection);
});

test("serializing a batch during either chili phase preserves the replay", () => {
  const start = { ...createRunState(18), tick: MAX_INPUT_BATCH - 10, heightM: 40 };
  const warning = advanceRun(start, 10);
  assert.equal(warning.tick, MAX_INPUT_BATCH);
  assert.equal(warning.chili.phase, "warning");
  const falling = advanceRun(JSON.parse(JSON.stringify(warning)), 55);
  assert.equal(falling.chili.phase, "falling");
  const replay = advanceRun(JSON.parse(JSON.stringify(falling)), 45);
  assert.deepEqual(replay, advanceRun(start, 110));
  assert.equal(replay.lives, 2);
});

test("an independent fall spends a life, preserves the best height and ends at zero", () => {
  const origin = createRunState(54);
  const state = {
    ...origin,
    tick: 420,
    heightM: 34,
    peakTick: 202,
    player: { ...origin.player, x: 0, y: origin.cameraY + VIEWPORT.height, isGrounded: false },
  };
  const next = stepRun(state, 0);
  assert.equal(next.lives, 2);
  assert.equal(next.heightM, 34);
  assert.equal(next.peakTick, 202);
  assert.deepEqual(next.player, origin.player);
  const finished = stepRun({ ...state, lives: 1 }, 0);
  assert.equal(finished.lives, 0);
  assert.equal(stepRun(finished, INPUT.jump), finished);
  assert.deepEqual(getRunResult(finished), { heightM: 34, timeToPeakMs: 3367, durationMs: 7017 });
  assert.equal(stepRun(standingAtSpikes("active", 1), 0).lives, 0);
});

test("batch boundaries and SQL state serialization preserve deterministic scoring", () => {
  let live = createRunState(40);
  let replay = createRunState(40);
  const inputs = Array.from({ length: 1100 }, (_, index) => {
    if (index < 610) return 0;
    if (index === 610) return INPUT.jump;
    return index > 712 ? (INPUT.right | INPUT.down) : 0;
  });
  for (const [index, input] of inputs.entries()) {
    live = stepRun(live, input);
    if (index === 600) replay = JSON.parse(JSON.stringify(replay));
    replay = stepRun(replay, input);
  }
  assert.deepEqual(replay, live);
  assert.equal(replay.lives, 0);
  assert.ok(replay.heightM > 20);
});
