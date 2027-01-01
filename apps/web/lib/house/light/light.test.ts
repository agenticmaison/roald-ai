import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import { expect, it } from "vitest";
import { createBareScene } from "./scene.ts";

// Every point that has stored light, in order.
const fingerprint = (pieces: ReturnType<typeof createBareScene>["pieces"]) => {
  const hash = createHash("sha256");
  for (const { mesh, source } of pieces) {
    if (source === "point" || source === "moving") {
      const { array } = mesh.geometry.attributes.position;
      // The small shift keeps exact halves from rounding both ways.
      hash.update(
        Int32Array.from(array, (value) => Math.round(value * 1000 + 0.13))
      );
    }
  }
  return hash.digest("hex").slice(0, 16);
};

it("has light for the model as it is now (see README.md)", () => {
  const { pieces } = createBareScene();
  const points = pieces
    .filter(({ source }) => source === "point" || source === "moving")
    .reduce((sum, { count }) => sum + count, 0);
  expect(statSync(new URL("./points.bin", import.meta.url)).size).toBe(points);
  expect(fingerprint(pieces)).toMatchInlineSnapshot(`"d23573a9e2610ec1"`);
});
