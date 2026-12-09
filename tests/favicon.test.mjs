import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

const appDirectory = new URL("../app/", import.meta.url);

test("the single Next.js app icon is a lightweight 64px RGBA PNG", async () => {
  const files = (await readdir(appDirectory)).filter((name) => /^(?:icon|favicon)\./.test(name));
  assert.deepEqual(files, ["icon.png"]);

  const image = await readFile(new URL("icon.png", appDirectory));
  assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(image.readUInt32BE(16), 64);
  assert.equal(image.readUInt32BE(20), 64);
  assert.equal(image[24], 8);
  assert.equal(image[25], 6);
  assert.ok(image.length < 50 * 1024);
});
