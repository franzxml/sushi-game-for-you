// @ts-check

export const WORLD = Object.freeze({ width: 1000 });
export const VIEWPORT = Object.freeze({ width: 1000, height: 600 });

export const PLAYER = Object.freeze({
  width: 38,
  height: 52,
  spawnX: 481,
  spawnY: -52,
});

export const PHYSICS = Object.freeze({
  gravity: 1800,
  fastFallMultiplier: 2.25,
  moveSpeed: 360,
  jumpSpeed: 720,
  sushiJumpSpeed: 980,
  knockbackSpeed: 420,
  maxFallSpeed: 1100,
  maxDeltaTime: 0.032,
});

export const TICKS_PER_SECOND = 60;
export const MAX_INPUT_BATCH = 600;
export const RULES_VERSION = 2;
export const STARTING_LIVES = 3;
export const INPUT = Object.freeze({ left: 1, right: 2, down: 4, jump: 8 });
export const CHILI_SIZE = 56;

const STEP_SECONDS = 1 / TICKS_PER_SECOND;
const ROWS_PER_TIER = 12;
const FINAL_TIER = 5;
const BASE_RISE = 100;
const RISE_PER_TIER = 3;
const PATH_CENTERS = [500, 650, 780, 665, 515, 365, 230, 350];
const SPIKE_HIDDEN_TICKS = 90;
const SPIKE_WARNING_TICKS = 30;
const SPIKE_CYCLE_TICKS = 180;
const CHILI_START_HEIGHT = 40;
const CHILI_WARNING_TICKS = 54;
const CHILI_FALL_PER_TICK = 15;
const CHILI_RESPAWN_TICKS = 180;
const KNOCKBACK_TICKS = 14;
const INVULNERABLE_TICKS = 60;

/** @typedef {{ x: number, y: number, width: number, height: number }} Rectangle */
/** @typedef {{ x: number, y: number, velocityX: number, velocityY: number, isGrounded: boolean }} PlayerState */
/** @typedef {{ left: boolean, right: boolean, down: boolean }} MoveInput */
/** @typedef {Rectangle & { offset: number }} Spikes */
/** @typedef {Rectangle & { index: number, sushi: Rectangle | null, spikes: Spikes | null }} LevelRow */
/** @typedef {{ phase: "warning", x: number, dropTick: number } | (Rectangle & { phase: "falling" })} Chili */
/**
 * @typedef {{
 *   seed: number,
 *   player: PlayerState,
 *   tick: number,
 *   cameraY: number,
 *   lives: number,
 *   heightM: number,
 *   peakTick: number,
 *   safeRow: number,
 *   collectedRows: number[],
 *   chili: Chili | null,
 *   nextChiliTick: number,
 *   ignoredRow: number | null,
 *   knockbackDirection: number,
 *   knockbackUntil: number,
 *   invulnerableUntil: number,
 *   fallingFromHit: boolean,
 *   respawns: number,
 * }} RunState
 */

export function createInitialPlayer() {
  return {
    x: Number(PLAYER.spawnX),
    y: Number(PLAYER.spawnY),
    velocityX: 0,
    velocityY: 0,
    isGrounded: true,
  };
}

export function createInitialCamera() {
  return 80 - VIEWPORT.height;
}

/** @param {number} seed @returns {RunState} */
export function createRunState(seed) {
  return {
    seed,
    player: createInitialPlayer(),
    tick: 0,
    cameraY: createInitialCamera(),
    lives: STARTING_LIVES,
    heightM: 0,
    peakTick: 0,
    safeRow: 0,
    collectedRows: [],
    chili: null,
    nextChiliTick: 0,
    ignoredRow: null,
    knockbackDirection: 0,
    knockbackUntil: 0,
    invulnerableUntil: 0,
    fallingFromHit: false,
    respawns: 0,
  };
}

/** @param {number} tick */
export function ticksToMs(tick) {
  return Math.round((tick * 1000) / TICKS_PER_SECOND);
}

/** @param {RunState} state */
export function getRunResult(state) {
  return {
    heightM: state.heightM,
    timeToPeakMs: ticksToMs(state.peakTick),
    durationMs: ticksToMs(state.tick),
  };
}

/** @param {number} seed @param {number} index */
function rowRandom(seed, index) {
  let value = (seed ^ Math.imul(index + 1, 0x9e3779b9)) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
  return (value ^ (value >>> 15)) >>> 0;
}

/** @param {number} tier */
function tierRise(tier) {
  return BASE_RISE + tier * RISE_PER_TIER;
}

/** @param {number} index @param {number} tier */
function platformY(index, tier) {
  const earlierRows = tier * ROWS_PER_TIER;
  const earlierRise =
    ROWS_PER_TIER * (tier * BASE_RISE + (RISE_PER_TIER * tier * (tier - 1)) / 2);

  return -(earlierRise + (index - earlierRows) * tierRise(tier));
}

/** @param {number} seed @param {number} index @returns {LevelRow} */
export function getLevelRow(seed, index) {
  const variation = rowRandom(seed, index);
  const mirror = (rowRandom(seed, 0) & 1) === 0;
  const tier = Math.min(FINAL_TIER, Math.max(0, Math.floor((index - 1) / ROWS_PER_TIER)));
  const y = index === 0 ? 0 : platformY(index, tier);
  const width = index === 0 ? 360 : 170 - tier * 10;
  const pathCenter = PATH_CENTERS[(index + PATH_CENTERS.length - 1) % PATH_CENTERS.length];
  const jitter = (variation % 49) - 24;
  const center = index === 0 ? WORLD.width / 2 : (mirror ? WORLD.width - pathCenter : pathCenter) + jitter;
  const x = center - width / 2;

  const sushi = index % 4 === 0 ? {
    x: center + ((variation >>> 9) % 33) - 16 - 18,
    y: y - 132,
    width: 36,
    height: 24,
  } : null;

  const hasSpikes = index === 3 ||
    (index > 3 && index % 2 === 1 && ((variation >>> 10) % 6) <= tier);
  const spikes = hasSpikes ? {
    x: (variation & 2) === 0 ? x + 4 : x + width - 36,
    y: y - 30,
    width: 32,
    height: 30,
    offset: (variation >>> 16) % SPIKE_CYCLE_TICKS,
  } : null;

  return { index, x, y, width, height: index === 0 ? 64 : 20, sushi, spikes };
}

/** @param {number} y */
function rowAtOrBelow(y) {
  let elevation = Math.max(0, -y);
  let index = 0;
  for (let tier = 0; tier < FINAL_TIER; tier++) {
    const bandHeight = tierRise(tier) * ROWS_PER_TIER;
    if (elevation < bandHeight) return index + Math.floor(elevation / tierRise(tier));
    elevation -= bandHeight;
    index += ROWS_PER_TIER;
  }
  return index + Math.floor(elevation / tierRise(FINAL_TIER));
}

/** @param {number} seed @param {number} top @param {number} bottom */
function getRowsInBand(seed, top, bottom) {
  const rows = [];
  const last = rowAtOrBelow(top) + 1;
  for (let index = rowAtOrBelow(bottom); index <= last; index++) {
    rows.push(getLevelRow(seed, index));
  }
  return rows;
}

/** @param {number} seed @param {number} cameraY */
export function getVisibleRows(seed, cameraY) {
  // A row just below the viewport can still have a visible sushi pickup.
  return getRowsInBand(seed, cameraY - 36, cameraY + VIEWPORT.height + 132);
}

/** @param {Spikes} spikes @param {number} tick */
export function getSpikePhase(spikes, tick) {
  const phase = (tick + spikes.offset) % SPIKE_CYCLE_TICKS;
  if (phase < SPIKE_HIDDEN_TICKS) return "hidden";
  if (phase < SPIKE_HIDDEN_TICKS + SPIKE_WARNING_TICKS) return "warning";
  return "active";
}

/** @param {number} cameraY @param {number} playerY */
export function stepCamera(cameraY, playerY) {
  const followY = playerY + PLAYER.height / 2 - VIEWPORT.height * 0.58;
  return Math.min(cameraY, followY);
}

/** @param {number} playerY @param {number} cameraY */
export function hasPlayerFallen(playerY, cameraY) {
  return playerY >= cameraY + VIEWPORT.height;
}

/**
 * @param {PlayerState} player
 * @param {MoveInput} input
 * @param {boolean} jumpRequested
 * @param {number} deltaTime
 * @param {ReadonlyArray<Rectangle>} platforms
 */
export function stepPlayer(player, input, jumpRequested, deltaTime, platforms) {
  const dt = Math.max(0, Math.min(deltaTime, PHYSICS.maxDeltaTime));
  const direction = Number(input.right) - Number(input.left);
  const velocityX = direction * PHYSICS.moveSpeed;
  let velocityY = jumpRequested && player.isGrounded ? -PHYSICS.jumpSpeed : player.velocityY;

  const fallingGravity =
    input.down && velocityY >= 0 ? PHYSICS.gravity * PHYSICS.fastFallMultiplier : PHYSICS.gravity;
  velocityY = Math.min(velocityY + fallingGravity * dt, PHYSICS.maxFallSpeed);

  const x = Math.min(Math.max(0, player.x + velocityX * dt), WORLD.width - PLAYER.width);
  const y = player.y + velocityY * dt;

  if (velocityY >= 0) {
    const previousBottom = player.y + PLAYER.height;
    const nextBottom = y + PLAYER.height;
    let floor = null;
    for (const platform of platforms) {
      if (
        overlapsHorizontally(x, platform) &&
        previousBottom <= platform.y + 0.5 &&
        nextBottom >= platform.y &&
        (floor === null || platform.y < floor.y)
      ) {
        floor = platform;
      }
    }
    if (floor) {
      return { x, y: floor.y - PLAYER.height, velocityX, velocityY: 0, isGrounded: true };
    }
  }

  return { x, y, velocityX, velocityY, isGrounded: false };
}

/** @param {number} playerX @param {Rectangle} rectangle */
function overlapsHorizontally(playerX, rectangle) {
  return playerX + PLAYER.width > rectangle.x && playerX < rectangle.x + rectangle.width;
}

/** @param {PlayerState} player @param {Rectangle} rectangle */
function overlaps(player, rectangle) {
  return overlapsHorizontally(player.x, rectangle) &&
    player.y < rectangle.y + rectangle.height && player.y + PLAYER.height > rectangle.y;
}

/** @param {number} heightM */
function chiliIntervalTicks(heightM) {
  if (heightM >= 200) return 150;
  if (heightM >= 100) return 180;
  return 240;
}

/** @param {RunState} state @param {boolean} canTakeHit @returns {Chili | null} */
function stepChili(state, canTakeHit) {
  const { chili, tick, cameraY, heightM, nextChiliTick, player } = state;
  if (chili?.phase === "warning") {
    if (tick < chili.dropTick) return chili;
    return { phase: "falling", x: chili.x, y: cameraY, width: CHILI_SIZE, height: CHILI_SIZE };
  }
  if (chili?.phase === "falling") {
    const y = chili.y + CHILI_FALL_PER_TICK;
    return y >= cameraY + VIEWPORT.height ? null : { ...chili, y };
  }
  if (!canTakeHit || heightM < CHILI_START_HEIGHT || tick < nextChiliTick) return null;

  const x = Math.min(Math.max(0, player.x + (PLAYER.width - CHILI_SIZE) / 2), WORLD.width - CHILI_SIZE);
  return { phase: "warning", x, dropTick: tick + CHILI_WARNING_TICKS };
}

/** @param {LevelRow} row */
function playerOnSafePlatform(row) {
  let left = row.x;
  let right = row.x + row.width;
  if (row.spikes) {
    if (row.spikes.x - row.x < row.width / 2) {
      left = row.spikes.x + row.spikes.width;
    } else {
      right = row.spikes.x;
    }
  }
  return {
    x: (left + right - PLAYER.width) / 2,
    y: row.y - PLAYER.height,
    velocityX: 0,
    velocityY: 0,
    isGrounded: true,
  };
}

/** @param {RunState} state @param {number} mask @returns {RunState} */
export function stepRun(state, mask) {
  if (state.lives === 0) return state;

  const tick = state.tick + 1;
  const inKnockback = tick <= state.knockbackUntil;
  const input = inKnockback
    ? { left: state.knockbackDirection < 0, right: state.knockbackDirection > 0, down: false }
    : { left: Boolean(mask & INPUT.left), right: Boolean(mask & INPUT.right), down: Boolean(mask & INPUT.down) };
  const rows = getRowsInBand(state.seed, state.player.y - 32, state.player.y + PLAYER.height + 160);
  const ignored = state.ignoredRow === null ? null : getLevelRow(state.seed, state.ignoredRow);
  const droppingThrough = ignored !== null && state.player.y < ignored.y + ignored.height;
  const platforms = droppingThrough ? rows.filter((row) => row.index !== ignored.index) : rows;
  const player = stepPlayer(state.player, input, !inKnockback && Boolean(mask & INPUT.jump), STEP_SECONDS, platforms);

  const next = { ...state, tick, player, ignoredRow: droppingThrough ? state.ignoredRow : null };
  const heightM = Math.max(0, Math.floor((PLAYER.spawnY - player.y) / 10));
  if (heightM > state.heightM) {
    next.heightM = heightM;
    next.peakTick = tick;
  }
  next.cameraY = stepCamera(state.cameraY, player.y);

  const canTakeHit = tick > state.invulnerableUntil && !state.fallingFromHit;
  const chili = stepChili(next, canTakeHit);
  next.chili = chili;
  if (state.chili === null && chili !== null) next.nextChiliTick = tick + chiliIntervalTicks(next.heightM);

  const spikeHit = canTakeHit
    ? rows.find((row) => row.spikes && getSpikePhase(row.spikes, tick) === "active" && overlaps(player, row.spikes))
    : undefined;
  const chiliHit = canTakeHit && chili?.phase === "falling" && overlaps(player, chili) ? chili : null;
  const hit = spikeHit?.spikes ?? chiliHit;
  const landedOn = player.isGrounded
    ? platforms.find((row) => row.y === player.y + PLAYER.height && overlapsHorizontally(player.x, row))
    : undefined;

  if (hit) {
    next.lives--;
    next.player = { ...player, velocityY: PHYSICS.knockbackSpeed, isGrounded: false };
    next.ignoredRow = spikeHit?.index ?? landedOn?.index ?? next.ignoredRow;
    next.knockbackDirection = player.x + PLAYER.width / 2 < hit.x + hit.width / 2 ? -1 : 1;
    next.knockbackUntil = tick + KNOCKBACK_TICKS;
    next.invulnerableUntil = tick + INVULNERABLE_TICKS;
    next.fallingFromHit = true;
    if (chiliHit) next.chili = null;
  } else if (player.isGrounded) {
    if (landedOn) next.safeRow = landedOn.index;
    next.fallingFromHit = false;
  } else {
    const pickup = rows.find((row) => row.sushi && overlaps(player, row.sushi) && !state.collectedRows.includes(row.index));
    if (pickup) {
      next.collectedRows = [...state.collectedRows, pickup.index];
      next.player = { ...player, velocityY: Math.min(player.velocityY, -PHYSICS.sushiJumpSpeed) };
    }
  }

  if (next.lives > 0 && hasPlayerFallen(player.y, next.cameraY)) {
    if (!next.fallingFromHit) next.lives--;
    if (next.lives > 0) {
      next.player = playerOnSafePlatform(getLevelRow(state.seed, next.safeRow));
      next.cameraY = stepCamera(createInitialCamera(), next.player.y);
      next.chili = null;
      next.nextChiliTick = tick + CHILI_RESPAWN_TICKS;
      next.ignoredRow = null;
      next.knockbackUntil = 0;
      next.invulnerableUntil = tick + INVULNERABLE_TICKS;
      next.fallingFromHit = false;
      next.respawns++;
    }
  }

  return next;
}
