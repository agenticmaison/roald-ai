# The light on the house

The soft light and shadows in the 3D house on the landing page are worked out once, here, and only looked up in the browser (`../materials.ts`). That is what keeps it both good-looking and light to run.

- `ring-*.webp` and `stage-*.webp` hold the light on the wall and on the stage: one picture for the three open rooms, a colour channel each, and one for the closed house.
- `points.bin` holds one byte for every point of everything else, in the order that the model joins its parts.

**Do this again after any change to the shapes, or to the order they are made in.** `light.test.ts` fails until you do. Changing colours, words, movement or the layout doesn't need it.

```bash
cd apps/web/lib/house/light
pip install embreex numpy pillow    # once, in a virtual environment
node export.ts /tmp/house           # writes the model's points
python bake.py /tmp/house           # a minute or two; writes the files here
```

Then run `pnpm --filter web test -u`, and look at all three rooms.

Keep `three` at the version in `package.json` unless you look at the whole page again: a newer one (0.187 was tried) cuts the letters up in another order and shows brass paler.
