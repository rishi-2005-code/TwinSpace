"""Meridian Tower, a fictional stepped office block with planted terraces."""

import math

from .foundry import fans
from .geometry import Drawing

GLASS = ("385768", "glass")
FRAME = "233743"
STONE = ("dfd6c2", "tile")
BRONZE = "b58349"


def level(d, x, y, z, w, h, depth, start, finish):
    d.box(x, y, z, w, h, depth, GLASS)
    a = x - w * 0.5
    for i in range(int(w / 1.6) + 1):
        px = a + i * 1.6
        for side in [-1, 1]:
            d.box(
                px,
                y,
                z + side * (depth * 0.5 + 0.118),
                0.135 if i % 3 else 0.31,
                h,
                0.29,
                BRONZE if i % 3 else STONE,
            )
    for j in range(int(depth / 1.6) + 1):
        pz = z - depth * 0.5 + j * 1.6
        for side in [-1, 1]:
            d.box(
                x + side * (w * 0.5 + 0.07),
                y,
                pz,
                0.23,
                h,
                0.142 if j % 3 else 0.27,
                BRONZE if j % 3 else STONE,
            )
    for i in range(start, finish + 1):
        off = y + (i - start) * 3.32
        d.box(x, off, z, w + 0.84, 0.37, depth + 0.82, STONE)
        d.box(x, off + 0.38, z, w + 0.2, 0.21, depth + 0.18, FRAME)
        if i != finish:
            d.box(x, off + 2.54, z, w + 0.155, 0.09, depth + 0.28, FRAME)
    d.box(x, y + h + 0.58, z, w + 0.31, 0.1, depth + 0.31, "979fa0", "gravel")
    for s in [-1, 1]:
        d.box(x, y + h + 0.53, z + s * (depth / 2 + 0.31), w + 0.89, 0.7, 0.16, STONE)
        d.box(x + s * (w / 2 + 0.31), y + h + 0.53, z, 0.16, 0.7, depth + 0.74, STONE)


def generate():
    d = Drawing()
    d.box(0, -0.43, 0, 40, 0.48, 31.5, "b3ada6", "concrete")
    d.box(0, 0.05, -1, 38.8, 0.24, 25.9, "d0c6af", "paver")
    d.box(0, 0.06, 13.87, 39.98, 0.018, 3.59, "737578", "asphalt")
    for j in range(10):
        d.strip(-19.3 + 4 * j, 14.03, -17.4 + 4 * j, 14.03, 0.12, "e7e8df", 0.094)
    d.box(0, 0.29, -1.29, 31.2, 4.98, 19.2, GLASS)
    for i in range(19):
        d.box(-15.4 + i * 1.71, 0.31, 8.37, 0.24, 4.96, 0.25, FRAME)
    for i in range(10):
        d.box(-15.21 + i * 3.38, 0.29, 8.88, 0.48, 5.05, 0.59, STONE)
    for i in range(4):
        d.box(0, 0.07 * i + 0.08, 11.67 - 0.49 * i, 8.8, 0.16, 0.63, STONE)
    d.box(0, 0.31, 8.8, 6.87, 3.12, 1.18, "243541", "glass")
    d.box(0, 3.5, 9.39, 9.64, 0.32, 4.77, BRONZE)
    for i in range(5):
        d.box(-3.16 + i * 1.58, 0.3, 9.445, 0.092, 3.19, 0.08, "c8d0d1")
    level(d, 0, 5.25, -1.2, 32, 6.64, 19.2, 0, 2)
    level(d, -3.2, 12.58, -2.8, 25.6, 9.96, 16, 0, 3)
    level(d, -5.6, 23.22, -4.4, 20.8, 9.96, 12.8, 0, 3)
    d.box(-9.4, 33.9, -6.2, 9.54, 2.17, 5.75, "606968", "rib")
    d.box(-9.4, 36.07, -6.2, 9.72, 0.18, 5.91, STONE)
    fans(d, -0.21, -5.96, 33.95, 3)
    d.box(-5.12, 33.94, -0.56, 15, 0.18, 2.9, "263f4a", "solar")
    for y, x, z in [(12.59, 12.7, 6.1), (23.26, 7.27, 3.04)]:
        d.bushes(-0.36, z + 0.63, x * 2 + 0.77, 0.93, y)
        for i in range(4):
            d.tree(x, z - 1 - i * 4, 3.61 + 0.3 * (i % 2), "74923a", y)
    for i in range(5):
        d.tree(18.06, -10.69 + i * 5.29, 6.16 if i % 2 == 0 else 5.42, "769347", 0.35)
    for x in [-16.87, -10.5, 11.65]:
        d.tree(x, 10.32, 5.65, "779743", 0.35)
    d.bushes(-11.11, 10.9, 11.18, 1.1, 0.33)
    d.bushes(11.41, 10.95, 11.07, 1.1, 0.33)
    d.car(-9.98, 13.89, "f3efea", math.pi / 2, 0.09)
    d.car(14.46, 13.89, "252f37", math.pi / 2, 0.09)
    return d
