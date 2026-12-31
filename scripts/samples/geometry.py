"""Tiny architectural drafting helpers for the original bundled examples.

Coordinates are metres with y up. A patch is an outward-facing planar quad.
The fourth vertex of a triangular patch repeats the third.
"""

import math
import random
from dataclasses import dataclass

import numpy as np


@dataclass
class Patch:
    vertices: np.ndarray
    color: str
    style: str


def unit(a):
    return a / (np.linalg.norm(a) or 1)


def tint(c, factor):
    return "".join(f"{max(0, min(255, round(int(c[i : i + 2], 16) * factor))):02x}" for i in (0, 2, 4))


class Drawing:
    def __init__(self):
        self.patches = []
        self.rng = random.Random(2186)
        self.matrix = np.eye(3)
        self.offset = np.zeros(3)

    def origin(self, x=0, y=0, z=0, angle=0):
        c, s = math.cos(angle), math.sin(angle)
        self.matrix = np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])
        self.offset = np.array([x, y, z])

    def patch(self, vertices, color, style="", normal=None):
        v = np.array(vertices, dtype="f")
        if normal is not None and np.dot(normal, np.cross(v[1] - v[0], v[2] - v[0])) < 0:
            v = v[::-1]
        if len(v) == 3:
            v = v[[0, 1, 2, 2]]
        if isinstance(color, tuple):
            color, style = color
        self.patches.append(Patch(v @ self.matrix + self.offset, color, style))

    def box(self, x, y, z, w, h, d, color, style="", sides="fbrltu"):
        """Centered in x and z, bottom at y."""
        a, b = x - w / 2, x + w / 2
        e, f = z - d / 2, z + d / 2
        t = y + h
        corners = np.array(
            [[a, y, e], [b, y, e], [b, y, f], [a, y, f], [a, t, e], [b, t, e], [b, t, f], [a, t, f]]
        )
        for name, face in (
            ("f", [3, 2, 6, 7]),
            ("b", [1, 0, 4, 5]),
            ("r", [2, 1, 5, 6]),
            ("l", [0, 3, 7, 4]),
            ("t", [7, 6, 5, 4]),
            ("u", [0, 1, 2, 3]),
        ):
            if name in sides:
                self.patch(corners[face], color, style)

    def pipe(self, start, end, r, color, style="", sides=10, r2=None, caps=True):
        a, b = np.array(start), np.array(end)
        n = unit(b - a)
        axis = unit(np.cross(n, [1, 0, 0] if abs(n[0]) < 0.95 else [0, 1, 0]))
        v = np.cross(n, axis)
        angles = np.linspace(0, math.tau, sides + 1)[:, None]
        radii = axis * np.cos(angles) + v * np.sin(angles)
        low = a + r * radii
        high = b + (r if r2 is None else r2) * radii
        for i in range(sides):
            self.patch([low[i], low[i + 1], high[i + 1], high[i]], color, style)
            if caps:
                self.patch([b, high[i], high[i + 1]], color)
                self.patch([a, low[i + 1], low[i]], color)

    def tube(self, x, y, z, r, h, color, style="", sides=16, r2=None, caps=True):
        self.pipe((x, y, z), (x, y + h, z), r, color, style, sides, r2, caps)

    def beam(self, a, b, w, h, color):
        a, b = np.array(a), np.array(b)
        n = unit(b - a)
        right = unit(np.cross(n, [0, 1, 0] if abs(n[1]) < 0.98 else [0, 0, 1]))
        side = right * w / 2
        top = np.cross(n, right) * h / 2
        ring = np.array([-side - top, side - top, side + top, -side + top])
        self.patch(a + ring[::-1], color)
        self.patch(b + ring, color)
        for j in range(4):
            self.patch([a + ring[j - 1], a + ring[j], b + ring[j], b + ring[j - 1]], color)

    def strip(self, x1, z1, x2, z2, width, color, y=0.017):
        offset = unit(np.array([z1 - z2, 0, x2 - x1])) * width / 2
        a = np.array([x1, y, z1])
        b = np.array([x2, y, z2])
        self.patch([a + offset, b + offset, b - offset, a - offset], color, normal=[0, 1, 0])

    def crown(self, pos, radius, color, count):
        rng = self.rng
        # Fine sprays of asymmetrical leaves surrounding a darker inner canopy.
        for _ in range(count):
            theta = rng.uniform(0, math.tau)
            phi = rng.uniform(-1, 1)
            delta = math.sqrt(1 - phi * phi)
            v = np.array([math.sin(theta) * delta, phi, math.cos(theta) * delta])
            center = np.array(pos) + v * np.array(radius) * rng.uniform(0.28, 1.04) ** 0.55
            n = unit(
                v
                + np.array(
                    [
                        rng.uniform(-0.72, 0.72),
                        0.55 + rng.uniform(-0.32, 0.32),
                        rng.uniform(-0.72, 0.72),
                    ]
                )
            )
            right = unit(np.cross(n, [0, 0, 1]))
            top = np.cross(n, right)
            length = rng.uniform(0.105, 0.305) * min(radius) ** 0.65
            t = rng.random() * math.tau
            axis = (right * math.cos(t) + top * math.sin(t)) * length
            cross = (top * math.cos(t) - right * math.sin(t)) * length * rng.uniform(0.56, 1)
            shade = tint(color, rng.uniform(0.75, 1.22) + (n[1] * 0.12))
            self.patch([center - axis, center - cross, center + axis, center + cross], shade, "leaf")

    def tree(self, x, z, height=5.2, color="759148", y=0.06):
        r = self.rng
        trunk = (x + r.uniform(-0.12, 0.12), y + height * 0.58, z + r.uniform(-0.15, 0.15))
        self.pipe((x, y, z), trunk, 0.026 * height, "6b5540", sides=7, r2=0.07, caps=False)
        for i in range(10):
            theta = i * 2.4
            dist = height * (0.17 if i < 7 else 0.085) * r.uniform(0.62, 1.22)
            end = (
                x + dist * math.sin(theta),
                y + height * (0.47 + i * 0.042) + r.uniform(-0.25, 0.25),
                z + dist * math.cos(theta),
            )
            start = (x, trunk[1] - (10 - i) * height * 0.018, z)
            self.pipe(start, end, 0.048, "66513c", sides=4, r2=0.01, caps=False)
            s = height * r.uniform(0.14, 0.21)
            self.crown(end, [s, s * 1.08, s], tint(color, r.uniform(0.86, 1.12)), 270)

    def bushes(self, x, z, length, depth=0.85, y=0.12):
        self.box(x, y, z, length, 0.28, depth * 0.84, "4a6029")
        for i in range(max(1, round(length * 1.6))):
            center = (x - length / 2 + (i + 0.5) * 0.625, y + 0.35, z + self.rng.uniform(-0.1, 0.1))
            self.crown(
                center, (0.55, 0.36, depth * 0.65), self.rng.choice(["728932", "65823a", "859940"]), 84
            )

    def car(self, x, z, paint="deddd9", angle=0, y=0.02):
        self.origin(x, y, z, angle)
        self.box(0, 0.22, 0, 1.81, 0.56, 4.22, paint)
        self.box(0, 0.1, 0, 1.69, 0.16, 4.04, "2f3336")
        self.box(0, 0.77, 0.04, 1.77, 0.11, 3.97, paint)
        self.box(0, 0.87, -0.22, 1.61, 0.53, 2.33, "263744")
        self.box(0, 1.4, -0.22, 1.64, 0.075, 2.35, paint)
        self.patch(
            [[-0.81, 0.88, 1.68], [0.81, 0.88, 1.68], [0.81, 1.41, 0.93], [-0.81, 1.41, 0.93]],
            "344855",
            "glass",
        )
        for side in [-1, 1]:
            self.box(side * 0.62, 0.53, 2.113, 0.43, 0.16, 0.03, "f8f5d9")
            self.box(side * 0.67, 0.5, -2.114, 0.34, 0.21, 0.02, "bb2816")
            self.box(side * 0.815, 0.84, -0.22, 0.055, 0.58, 0.07, paint)
            self.box(side * 0.94, 0.89, 0.88, 0.23, 0.10, 0.18, paint)
            for off in [-1.32, 1.32]:
                self.pipe(
                    [0.76 * side, 0.315, off], [side * 0.962, 0.315, off], 0.31, "202122", sides=9
                )
                self.pipe(
                    [side * 0.963, 0.315, off], [side * 0.98, 0.315, off], 0.186, "b4b4b1", sides=9
                )
        self.box(0, 0.38, 2.12, 0.76, 0.18, 0.018, "23262a")
        self.origin()
