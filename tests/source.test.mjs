import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (file) => readFile(new URL("../" + file, import.meta.url), "utf8");

test("the start, gameplay, and result flow exposes Indonesian controls and ranked name entry", async () => {
  const source = await read("app/Game.tsx");
  const layout = await read("app/layout.tsx");
  assert.match(layout, /title: "Sushi Game for You"/);
  assert.match(layout, /<html lang="id">/);
  for (const phrase of [
    "Nama panggilan", "Mulai Mendaki", "Papan Peringkat", "Nyawa habis",
    "Tinggi terbaik", "Waktu capai", "Main Lagi", "Ganti Nama", "Main Tanpa Peringkat",
  ]) {
    assert.ok(source.includes(phrase), phrase);
  }
  assert.match(source, /requestRun\(player\.name\)/);
  assert.doesNotMatch(source, /localStorage|sessionStorage/);
});

test("keyboard and touch inputs are combined and cleaned up when the game ends or exits", async () => {
  const source = await read("app/Gameplay.tsx");
  for (const event of ["keydown", "keyup", "blur", "visibilitychange"]) {
    assert.ok(source.includes('addEventListener("' + event + '"'));
    assert.ok(source.includes('removeEventListener("' + event + '"'));
  }
  for (const key of ["KeyA", "KeyD", "KeyS", "KeyW", "Space"]) assert.ok(source.includes(key));
  assert.match(source, /keysRef\.current/);
  assert.match(source, /pointersRef\.current\.values\(\)/);
  assert.match(source, /INPUT\[action\]/);
  assert.match(source, /cancelAnimationFrame\(frameRequest\)/);
  assert.match(source, /clearInput\(true\)/);
  assert.match(source, /onFinish\(getRunResult\(next\)\)/);
});

test("the touch controls maintain pointer capture and accessible target sizes", async () => {
  const [source, css] = await Promise.all([read("app/Gameplay.tsx"), read("app/globals.css")]);
  for (const handler of ["onPointerDown", "onPointerUp", "onPointerCancel", "onLostPointerCapture"]) {
    assert.ok(source.includes(handler));
  }
  assert.match(source, /setPointerCapture\(event\.pointerId\)/);
  assert.match(source, /releasePointerCapture\(event\.pointerId\)/);
  assert.match(css, /\.touch-control \{[^}]*min-width: 72px;[^}]*min-height: 72px;/s);
  assert.match(css, /\.jump-button \{[^}]*min-height: 96px;/s);
  assert.match(css, /button:focus-visible/);
});

test("the game, menu, and favicon use the original sushi sprite", async () => {
  const [logo, game, page] = await Promise.all([
    read("app/PlayerLogo.tsx"),
    read("app/Gameplay.tsx"),
    read("app/Game.tsx"),
  ]);
  assert.match(logo, /src="\/assets\/sushi\.png"/);
  assert.match(game, /<PlayerLogo className="player-sprite"/);
  assert.match(page, /<PlayerLogo className="result-logo"/);
  assert.match(page, /<PlayerLogo className="brand-logo"/);
});

test("the live HUD avoids announcing progress each frame", async () => {
  const source = await read("app/Gameplay.tsx");
  assert.match(source, /Tinggi terbaik/);
  assert.match(source, /aria-label=\{.*nyawa/);
  assert.doesNotMatch(source, /aria-live|role="status"/);
});
