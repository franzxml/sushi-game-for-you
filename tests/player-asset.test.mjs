import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("the original sushi sprite also supplies the favicon", async () => {
  const sprite = await readFile(new URL("../public/assets/sushi.png", import.meta.url));
  const icon = await readFile(new URL("../app/icon.png", import.meta.url));
  assert.deepEqual(sprite, icon);
});
