"""Works out the soft light on the house and everything in it. See README.md.

    python bake.py <folder written by export.ts> [samples]
"""

import json
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from embreex import rtcore_scene as embree
from embreex.mesh_construction import TriangleMesh
from PIL import Image

MODEL = Path(sys.argv[1])
SAMPLES = int(sys.argv[2]) if len(sys.argv) > 2 else 180
HERE = Path(__file__).parent

# How strong the sun, the sky and the lamp above each room are.
SUN, SKY, LAMP = 0.66, 0.62, 0.55
LAMPS = [(1.6, 5.5, -2.5), (1.6, 6.5, 3.5), (-1.0, 7.5, 6.0)]
# The same sizes as in ring.ts and scene.ts.
OUTER, INNER, STAGE, TOP = 12.5, 11.12, 9.7, 5.3
# A tiny step off a surface, so that it doesn't shade itself.
LIFT = 0.012


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def dot(a, b):
    return (a * b).sum(-1)


class Model:
    def __init__(self, scene):
        triangles = np.fromfile(MODEL / f"triangles-{scene}.f32", "<f4").reshape(-1, 3, 3)
        paleness = np.fromfile(MODEL / f"paleness-{scene}.f32", "<f4")
        g = 60
        ground = np.array(
            [[[-g, 0, -g], [-g, 0, g], [g, 0, g]], [[-g, 0, -g], [g, 0, g], [g, 0, -g]]], "f4"
        )
        triangles = np.concatenate([triangles, ground])
        self.paleness = np.concatenate([paleness, [0.01, 0.01]]).astype("f4")
        a, b, c = triangles[:, 0], triangles[:, 1], triangles[:, 2]
        self.normals = unit(np.cross(b - a, c - a)).astype("f4")
        self.embree = embree.EmbreeScene()
        self.mesh = TriangleMesh(self.embree, triangles.astype("f4"))
        self.scene = scene
        self.random = np.random.default_rng(3 + scene)

    def hit(self, origins, directions):
        """The triangle each ray meets first (-1 for none), and how far off."""
        found = self.embree.run(
            origins.astype("f4"), directions.astype("f4"), query="INTERSECT", output=1
        )
        return found["primID"], found["tfar"]

    def to_sun(self, count):
        """The sun is a disc, which makes the edges of its shadows soft."""
        r = np.sqrt(self.random.random(count)) * 4.5
        a = self.random.random(count) * 6.2832
        return unit(
            np.stack([-13 + r * np.cos(a), 21 + r * np.sin(a), 13 + r * np.sin(a) * 0.4], -1)
        )

    def direct(self, points, normals):
        """Light straight from the sun, and in a room from its lamp."""
        way = self.to_sun(len(points))
        facing = np.maximum(0, dot(way, normals))
        light = np.zeros(len(points))
        on = facing > 0
        if on.any():
            met, _ = self.hit(points[on] + normals[on] * LIFT, way[on])
            light[on] = facing[on] * (met < 0)
        light *= SUN
        if self.scene < 3:
            way = np.array(LAMPS[self.scene]) - points
            far = np.linalg.norm(way, axis=-1)
            way = way / far[:, None]
            facing = np.maximum(0, dot(way, normals))
            on = (facing > 0) & (far < 10)
            if on.any():
                met, distance = self.hit(points[on] + normals[on] * LIFT, way[on])
                fade = np.clip(1 - (far[on] / 10) ** 4, 0, 1) ** 2
                strength = LAMP * 22 / np.pi * facing[on] * fade / np.maximum(far[on], 1.2) ** 1.6
                light[on] += strength * ((met < 0) | (distance > far[on]))
        return light

    def light(self, points, normals, samples):
        """Direct light, plus the sky and what nearby surfaces pass on."""
        light = np.zeros(len(points))
        across = unit(
            np.cross(np.where(np.abs(normals[:, [1]]) < 0.9, [[0, 1, 0]], [[1, 0, 0]]), normals)
        )
        along = np.cross(normals, across)
        for i in range(samples):
            light += self.direct(points, normals)
            u = (i + self.random.random(len(points))) / samples
            a = self.random.random(len(points)) * 6.2832
            r, up = np.sqrt(u), np.sqrt(1 - u)
            way = (
                across * (r * np.cos(a))[:, None]
                + along * (r * np.sin(a))[:, None]
                + normals * up[:, None]
            )
            met, distance = self.hit(points + normals * LIFT, way)
            sky = met < 0
            light[sky] += SKY * (0.55 + 0.45 * np.maximum(way[sky, 1], 0))
            near = ~sky
            if near.any():
                place = points[near] + way[near] * distance[near][:, None]
                facing = self.normals[met[near]]
                facing = np.where(dot(facing, way[near])[:, None] > 0, -facing, facing)
                light[near] += self.paleness[met[near]] * (self.direct(place, facing) + 0.22)
        return light / samples


def stage(model, size=320):
    """A picture of the stage's top, from above."""
    steps = (np.arange(size) + 0.5) / size * 2 * STAGE - STAGE
    x, z = np.meshgrid(steps, steps)
    inside = np.minimum(1, (STAGE - 0.03) / np.maximum(np.hypot(x, z), 1e-6))
    points = np.stack([x * inside, np.full_like(x, 0.3), z * inside], -1).reshape(-1, 3)
    up = np.tile([0.0, 1, 0], (len(points), 1))
    return model.light(points, up, SAMPLES * 2).reshape(size, size)


def ring(model, size=720):
    """The wall unrolled: 32 rows of its outside, 8 of its top, 32 of its inside."""
    a = ((np.arange(size) + 0.5) / size - 0.5) * 2 * np.pi

    def row(r, y, out, up):
        return (
            np.stack([r * np.sin(a), np.full(size, y), r * np.cos(a)], -1),
            np.stack([out * np.sin(a), np.full(size, up), out * np.cos(a)], -1),
        )

    rows = [row(OUTER + 0.004, i / 31 * TOP, 1.0, 0.0) for i in range(32)]
    for i in range(8):
        across = min(1, max(0, (i - 1.5) / 4))
        rows.append(row(INNER + 0.03 + (OUTER - INNER - 0.06) * across, TOP + 0.004, 0.0, 1.0))
    rows += [row(INNER - 0.004, i / 31 * TOP, -1.0, 0.0) for i in range(32)]
    points, normals = (np.concatenate(part) for part in zip(*rows))
    return model.light(points, normals, SAMPLES * 2).reshape(72, size)


def blur(light, radius, around=False):
    steps = np.arange(-3 * radius, 3 * radius + 1)
    weights = np.exp(-(steps**2) / (2 * radius * radius))
    weights /= weights.sum()

    def along(values, axis, mode):
        return np.apply_along_axis(
            lambda line: np.convolve(np.pad(line, 3 * radius, mode=mode), weights, "valid"),
            axis,
            values,
        )

    if around:
        return along(light, 1, "wrap")
    return along(along(light, 1, "edge"), 0, "edge")


def encode(light):
    """More steps for the dark values. The shaders in materials.ts undo it."""
    return np.clip(np.sqrt(np.maximum(light, 0) / 1.2) * 255 + 0.5, 0, 255)


def read_points(scene, piece):
    return np.fromfile(MODEL / f"points-{scene}-{piece}.f32", "<f4").reshape(-1, 6)


def work(job):
    kind, scene, piece = job
    model = Model(scene)
    if kind == "stage":
        return job, blur(stage(model), 2)
    if kind == "ring":
        return job, blur(ring(model), 3, around=True)
    values = read_points(scene, piece).astype("f8")
    return job, model.light(values[:, :3], unit(values[:, 3:]), SAMPLES)


def stored(light, scene, piece, about):
    if about["source"] == "moving":
        return np.clip(light / 0.62, 0, 1) * 255
    if about["material"] == "globe":
        # The shiny globe shows every speck, so it is smoothed.
        padded = np.pad(light.reshape(81, 113), 3, mode="edge")
        windows = np.lib.stride_tricks.sliding_window_view(padded, (7, 7))
        light = np.median(windows.reshape(81, 113, -1), -1).ravel()
    if scene == 4:
        # The top of the letters is as light as the logo on the page.
        light = np.where(read_points(scene, piece)[:, 4] > 0.5, 1.02, light)
    return encode(light)


def save(name, channels):
    picture = Image.fromarray(np.stack([encode(c).astype("u1") for c in channels], -1))
    picture.save(HERE / name, "WEBP", lossless=True, quality=100, method=6)


if __name__ == "__main__":
    about = json.loads((MODEL / "scenes.json").read_text())
    jobs = [(kind, scene, 0) for kind in ("stage", "ring") for scene in range(4)]
    jobs += [
        ("points", scene, piece)
        for scene, pieces in enumerate(about["scenes"])
        for piece in range(len(pieces))
    ]
    points = np.zeros(about["total"], "u1")
    pictures = {"ring": {}, "stage": {}}
    with Pool() as pool:
        for (kind, scene, piece), light in pool.imap_unordered(work, jobs):
            if kind in pictures:
                pictures[kind][scene] = light
                continue
            one = about["scenes"][scene][piece]
            points[one["from"] : one["from"] + one["count"]] = stored(light, scene, piece, one)
    for kind, scenes in pictures.items():
        # A colour channel for each open room, then the closed house.
        save(f"{kind}-open.webp", [scenes[0], scenes[1], scenes[2]])
        save(f"{kind}-closed.webp", [scenes[3]] * 3)
    (HERE / "points.bin").write_bytes(points.tobytes())
