"""Bake daylight, contact shading and procedural materials into a portable GLB.

The runtime uses the generated assets only. Embree is an optional authoring tool.
"""

import math
import time
from pathlib import Path

import cv2
import numpy as np
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene

from server.reconstruction.formats import Surface, write_glb, write_ply

from .geometry import unit


def colors(hex_strings):
    return np.array([[int(c[i : i + 2], 16) for i in (0, 2, 4)] for c in hex_strings], "f")


def material(base, xyz, normals, style, rng):
    x, y, z = xyz.T
    u = x * normals[:, 2] - z * normals[:, 0]
    horizontal = np.abs(normals[:, 1]) > 0.68
    u[horizontal] = x[horizontal]
    v = np.where(horizontal, -z, y)
    noise = rng.standard_normal(len(x), dtype="f")
    dust = rng.standard_normal(len(x), dtype="f")
    factor = 1 + 0.018 * noise
    if style == "brick":
        u = x + z
        row = np.floor(y / 0.133)
        s = u / 0.345 + row * 0.5
        col = np.floor(s)
        d = np.minimum(np.abs(s - np.round(s)) * 0.345, np.abs(y - np.round(y / 0.133) * 0.133))
        amount = np.mod(np.sin(col * 532.7 + row * 913.31) * 713.491, 1)
        factor += 0.23 * (amount - 0.5) + 0.034 * dust
        factor += np.sin(x * 2.3 + z * 0.24) * np.cos(y * 2.6 - z) * 0.033
        grout = np.clip((0.024 - d) * 34, 0, 0.65)[:, None]
        base = base * (1 - grout) + np.array([175, 154, 131]) * grout
        factor -= 0.17 * np.exp(-y * 0.57)
    elif style in ("concrete", "asphalt", "gravel", "paver"):
        factor += 0.036 * dust + 0.019 * np.sin(x * 0.93 - z * 1.58) * np.sin(z * 0.5 + x * 0.65)
        factor += 0.024 * np.sin(x * 0.61 + z * 0.13) * np.cos(y + 0.7 * z)
        if style == "gravel":
            factor += 0.074 * noise
        if style in ("concrete", "paver"):
            step = 3.3 if style == "concrete" else 1.24
            gaps = np.minimum(abs((u + 0.4) % step - step / 2), abs((v + 0.23) % step - step / 2))
            factor -= np.clip((0.029 - gaps) * 8.0, 0, 0.19)
    elif style == "glass":
        # Faint reflected skyline and sky falloff, with darker mullion edges.
        mix = np.clip(
            0.5 + np.sin(y * 0.87 + np.sin(u * 0.54) * 0.35) * 0.12 + 0.18 * np.sin(u * 0.26 - y * 0.3),
            0,
            1,
        )[:, None]
        base = base * (0.74 + 0.38 * mix) + np.array([29.0, 36.0, 42.0]) * mix
        factor += np.where(np.sin(2.8 * u) > 0, 0.055, -0.025)
        factor += np.where(np.sin(1.7 * y + u * 0.08) > 0.92, 0.09, 0.0)
    elif style in ("steel", "panel", "rib", "wood", "solar", "tile"):
        if style == "steel":
            factor += np.sin(28 * x) * 0.047 + np.cos(8.4 * x) * 0.041
            factor += np.where((x % 0.37) < 0.038, -0.10, 0.0)
            factor += np.sin(x * 2.3) * 0.027 + np.cos(z * 0.41) * 0.019
        if style == "panel":
            factor += np.sin(33 * u) * 0.087 + np.cos(8 * u) * 0.035
            factor -= 0.25 * ((u % 0.84) < 0.034)
        if style == "rib":
            factor += 0.13 * np.sin(31 * v)
            factor -= 0.17 * ((v % 0.31) < 0.032)
        if style == "wood":
            factor += 0.09 * np.sin(33 * u) + 0.03 * np.cos(67 * u + v * 0.5)
            factor -= 0.38 * ((u % 0.22) < 0.027)
        if style == "solar":
            factor += 0.26 * ((u % 0.31) < 0.025) + 0.23 * ((v % 0.32) < 0.025)
            factor += 0.4 * ((u % 1.24) < 0.035) + 0.4 * ((v % 1.6) < 0.037)
        if style == "tile":
            factor -= 0.20 * ((v % 0.81) < 0.022) + 0.20 * ((u % 1.22) < 0.024)
    elif style == "grass":
        factor += 0.07 * noise + 0.045 * np.sin(3 * x) * np.cos(1.4 * z)
    elif style == "water":
        factor += 0.055 * np.sin(20 * x + np.sin(18 * z * 0.91)) + 0.03 * np.cos(
            24 * z + 2 * np.sin(24 * x)
        )
        factor += 0.06 * np.sin(x * 0.6 + z)
    elif style == "metal":
        factor += 0.08 * np.cos(u * 1.3) + 0.09 * np.sin(z * 2 + x * 2)
    return base * factor[:, None]


class Bake:
    def __init__(self, drawing, draft=False):
        self.start = time.time()
        self.draft = draft
        self.rng = np.random.default_rng(537)
        self.points = np.asarray([p.vertices for p in drawing.patches], dtype="f")
        self.albedo = colors([p.color for p in drawing.patches])
        self.style = np.asarray([p.style for p in drawing.patches])
        p = self.points
        self.n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        self.n /= np.linalg.norm(self.n, axis=1, keepdims=True).clip(1e-10)
        self.tri = np.linalg.norm(p[:, 2] - p[:, 3], axis=1) < 1e-7
        self.soup = np.concatenate([p[:, [0, 1, 2]], p[~self.tri][:, [0, 2, 3]]])
        self.scene = EmbreeScene()
        self.geom = TriangleMesh(self.scene, np.ascontiguousarray(self.soup, dtype="f"))
        self.sun = unit(np.array([-0.5, 1.0, 0.75], "f"))
        self.progress("Drafted", len(self.points), "patches")

    def progress(self, *args):
        print(f"{time.time() - self.start:.1f}s", *args, flush=True)

    def irradiance(self, xyz, normals, fast=False):
        n = len(xyz)
        sun = self.sun
        origins = np.ascontiguousarray(xyz + normals * 0.004, dtype="f")
        N = 3 if fast or self.draft else 12
        sun_amount = np.zeros(n, "f")
        sun_power = np.maximum(normals @ sun, 0)
        for i in range(N):
            t = i * 2.39996
            direction = sun + 0.078 * math.sqrt((i + 0.5) / N) * np.array(
                [math.cos(t), 0, math.sin(t)], "f"
            )
            d = np.broadcast_to(direction, origins.shape).copy()
            sun_amount += self.scene.run(origins, d, query="OCCLUDED") == -1
        sun_amount /= N
        ambient = np.zeros(n, "f")
        samples = 5 if fast or self.draft else 20
        for _ in range(samples):
            d = self.rng.standard_normal(origins.shape, dtype="f")
            d /= np.linalg.norm(d, axis=1, keepdims=True).clip(1e-6)
            d += normals
            d /= np.linalg.norm(d, axis=1, keepdims=True).clip(1e-6)
            dist = self.scene.run(origins, d, query="DISTANCE")
            ambient += dist / (dist + 2.25)
        ambient /= samples
        sky = (0.50 + 0.50 * ambient) * (0.72 + 0.28 * normals[:, 1])
        light = sky[:, None] * np.array([0.744, 0.784, 0.858], "f")
        light += (sun_amount * sun_power)[:, None] * np.array([0.523, 0.47, 0.392], "f")
        return light

    def layout(self, density):
        p = self.points
        a = np.maximum(
            np.linalg.norm(p[:, 1] - p[:, 0], axis=1), np.linalg.norm(p[:, 2] - p[:, 3], axis=1)
        )
        b = np.maximum(
            np.linalg.norm(p[:, 2] - p[:, 1], axis=1), np.linalg.norm(p[:, 3] - p[:, 0], axis=1)
        )
        b[self.tri] = np.linalg.norm(p[self.tri, 2] - p[self.tri, 1], axis=1)
        use = (
            (a * b > 0.42)
            & (np.minimum(a, b) > 0.12)
            & (self.style != "leaf")
            & (~self.tri | np.isin(self.style, ["brick", "glass"]))
        )
        scale = np.where(self.style == "brick", 1.65, 1.0)
        scale *= np.where(np.isin(self.style, ["asphalt", "gravel", "grass", "concrete"]), 0.74, 1.0)
        scale *= np.where(self.style == "", 0.63, 1.0)
        scale *= np.where(self.n[:, 1] < -0.2, 0.18, 1.0)
        self.atlas_ids = np.where(use)[0]
        self.flat_ids = np.where(~use)[0]
        widths = np.maximum(4, np.ceil(a * density * scale).astype(int))
        heights = np.maximum(4, np.ceil(b * density * scale).astype(int))
        pad = 4
        target = 2048 if self.draft else 4096
        rects = []
        x = y = height = 0
        for i in self.atlas_ids[np.argsort(-heights[self.atlas_ids])]:
            w, h = widths[i], heights[i]
            if x + w + 2 * pad > target:
                y += height
                height = x = 0
            rects.append((i, x, y, w, h))
            height = max(height, h + 2 * pad)
            x += w + 2 * pad
        if y + height > target or widths.max() + 2 * pad > target:
            return self.layout(density * 0.91)
        self.rects = rects
        self.pad = pad
        self.width = target
        self.height = ((y + height + 3) // 4) * 4
        self.progress(
            "Atlas", target, self.height, f"@ {density:.1f} texels / m", "for", len(rects), "patches"
        )

    def _texture(self):
        uv = np.zeros((len(self.points), 4, 2), "f")
        img = np.zeros((self.height, self.width, 3), "u1")
        pad = self.pad
        for i, x, y, w, h in self.rects:
            u, v = x + pad, y + pad
            uv[i] = np.asarray([(u, v), (u + w, v), (u + w, v + h), (u, v + h)]) / [
                self.width,
                self.height,
            ]
            a, b, c, d = self.points[i]
            if self.tri[i]:
                d = a + c - b
                uv[i, 3] = uv[i, 2]
            xs = (np.arange(w, dtype="f") + 0.5) / w
            ys = (np.arange(h, dtype="f") + 0.5) / h
            coords = a + (b - a) * xs[None, :, None] + (d - a) * ys[:, None, None]
            coords += (a - b + c - d) * xs[None, :, None] * ys[:, None, None]
            xyz = coords.reshape(-1, 3)
            normals = np.broadcast_to(self.n[i], xyz.shape)
            color = material(self.albedo[i], xyz, normals, self.style[i], self.rng)
            light = self.irradiance(xyz, normals).reshape(h, w, 3)
            light = cv2.GaussianBlur(light, (5, 5), 0.96)
            if self.style[i] == "glass":
                light = light * 0.60 + 0.38
            if self.style[i] == "brick":
                light = light * 1.06
            baked = np.clip(color.reshape(h, w, 3) * light, 0, 255).astype("u1")
            img[y : y + h + 2 * pad, x : x + w + 2 * pad] = cv2.copyMakeBorder(
                baked, pad, pad, pad, pad, cv2.BORDER_REPLICATE
            )
        idx = self.atlas_ids
        first = 4 * np.arange(len(idx))[:, None] + np.array([0, 1, 2])
        second = 4 * np.where(~self.tri[idx])[0][:, None] + np.array([0, 2, 3])
        faces = np.concatenate((first, second))
        return Surface(
            self.points[idx].reshape(-1, 3), faces, uv[idx].reshape(-1, 2), img, name="Baked daylight"
        )

    def _flat(self):
        idx = self.flat_ids
        p = self.points[idx]
        mid = p.mean(1)
        n = self.n[idx]
        light = self.irradiance(mid, n, fast=True)
        leaf = self.style[idx] == "leaf"
        light[leaf] = 0.65 * light[leaf] + 0.31
        col = np.clip(self.albedo[idx] * light, 0, 255).astype("u1")
        first = 4 * np.arange(len(idx))[:, None] + np.array([0, 1, 2])
        second = 4 * np.where(~self.tri[idx])[0][:, None] + np.array([0, 2, 3])
        return Surface(
            p.reshape(-1, 3),
            np.concatenate([first, second]),
            colors=np.repeat(col, 4, axis=0),
            name="Details",
        )

    def output(self, path: Path, *, illustrative=False):
        path.mkdir(exist_ok=True, parents=True)
        self.layout(19 if self.draft else 45)
        parts = [self._flat(), self._texture()]
        self.progress("Baked")
        v = self.points.reshape(-1, 3)
        origin = (v.min(0) + v.max(0)) / 2
        scale = np.ptp(v, axis=0).max() / 10
        xyzs, colors = [], []
        for part in parts:
            f = part.vertices[part.faces]
            area = np.linalg.norm(np.cross(f[:, 1] - f[:, 0], f[:, 2] - f[:, 0]), axis=1)
            count = 220000 if part.uv is None else 390000
            if illustrative:
                count = 97000 if part.uv is None else 205000
            pick = self.rng.choice(len(area), count, p=area / area.sum())
            rand = self.rng.random((count, 2, 1), dtype="f")
            rand = np.where(rand.sum(1, keepdims=True) > 1, 1 - rand, rand)
            bar = np.concatenate((rand, 1 - rand.sum(1, keepdims=True)), axis=1)
            xyz = (f[pick] * bar).sum(1)
            if part.uv is None:
                rgb = part.colors[part.faces[pick, 0]]
            else:
                coord = (part.uv[part.faces[pick]] * bar).sum(1)
                rgb = part.texture[
                    (coord[:, 1] * self.height).astype(int), (coord[:, 0] * self.width).astype(int)
                ]
            visible = np.zeros(count, dtype=bool)
            for direction in ((1, 1, 1), (-1, 1, 1), (1, 1, -1), (-1, 1, -1), (0, 1, 0)):
                rays = np.broadcast_to(np.array(direction, "f"), xyz.shape).copy()
                visible |= self.scene.run(xyz + 0.01 * rays, rays, query="OCCLUDED") == -1
            xyzs.append((xyz[visible] - origin) / scale)
            colors.append(rgb[visible])
            part.vertices = (part.vertices - origin) / scale
        points = np.concatenate(xyzs)
        metadata = {"type": "authored example", "metresPerUnit": float(scale)}
        if illustrative:
            metadata["type"] = "Illustrative campus study"
            metadata["accuracy"] = "Estimated layout and dimensions. Not a survey or an as-built model."
        write_glb(path / "model.glb", parts, metadata)
        write_ply(path / "cloud.ply", points, np.concatenate(colors))
        self.progress("Saved", path, len(points), "points,", sum(len(s.faces) for s in parts), "faces")
        return dict(
            scale=float(scale),
            offset=origin.tolist(),
            faces=sum(len(s.faces) for s in parts),
            points=len(points),
        )
