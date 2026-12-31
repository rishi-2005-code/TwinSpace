"""Solstice House, a fictional hillside residence with shaded balconies."""

import math

from .geometry import Drawing

WHITE = ("eee9dd", "tile")
STONE = ("c4af93", "tile")
TIMBER = ("ab6740", "wood")
WATER = ("54c8cd", "water")
GLASS = ("38505c", "glass")
TRIM = "302f2b"
IVORY = "efe9dc"


def bay(d, x, y, z, w, h, panels):
    d.box(x, y, z, w, h, 0.08, GLASS)
    for i in range(panels + 1):
        d.box(x - w / 2 + w * i / panels, y, z + 0.064, 0.062, h, 0.09, TRIM)
    for level in (y + 0.05, y + h - 0.086):
        d.box(x, level, z + 0.067, w, 0.09, 0.09, TRIM)


def generate():
    d = Drawing()
    d.box(0, -0.52, 0, 29, 0.52, 22, "bab5a7", "concrete")
    d.box(0, 0, 0, 28.9, 0.1, 21.9, "839550", "grass")
    d.box(3.22, 0.1, 4.63, 19.99, 0.16, 10.13, "d1bba5", "paver")
    d.box(-10.1, 0.1, 4, 6.58, 0.089, 13.6, "afa99a", "concrete")
    d.box(-0.42, 0.1, -3.82, 22.84, 0.3, 12.1, IVORY)
    d.box(-7.46, 0.4, -3.93, 8.62, 3.85, 10.67, STONE)
    d.box(-8.53, 0.4, 1.43, 5.41, 3.2, 0.13, TIMBER)
    d.box(-8.53, 3.61, 1.43, 5.47, 0.26, 0.15, TRIM)
    d.box(-4.28, 0.4, 1.49, 1.64, 3.38, 0.09, "67442e", "wood")
    d.box(-3.76, 1.41, 1.58, 0.05, 1.26, 0.09, IVORY)
    d.box(3.82, 0.4, -4.37, 14.6, 3.65, 9.66, GLASS)
    bay(d, 3.85, 0.4, 0.52, 14.29, 3.63, 9)
    d.origin(11.13, 0, -4.4, math.pi / 2)
    bay(d, 0, 0.4, 0, 9.6, 3.62, 6)
    d.origin()
    for x in (-3.2, 3.24, 10.64):
        d.box(x, 0.4, 1.99, 0.24, 3.69, 0.22, TRIM)
    d.box(-0.4, 4.054, -3.64, 23.49, 0.47, 12.31, WHITE)
    d.box(-0.4, 3.94, -3.64, 23.37, 0.11, 12.23, TIMBER)
    for i in range(4):
        d.box(-4.12, 0.18 + i * 0.057, 3.7 - i * 0.37, 3.82, 0.095, 0.58, IVORY)
    for j in range(7):
        d.box(-4.14, 0.28, 5.4 + j * 0.77, 1.81, 0.057, 0.55, IVORY)
    # Cantilevered upper level, set back from the pool.
    d.box(1.36, 4.52, -4.34, 17.38, 3.39, 8.62, TIMBER)
    bay(d, 0.45, 4.59, 0.07, 13.01, 3.34, 8)
    d.box(-7.28, 4.47, -3.85, 0.46, 3.83, 10.02, WHITE)
    d.box(10.18, 4.5, -3.6, 0.46, 3.63, 9.94, WHITE)
    d.box(1.53, 7.89, -3.53, 18.02, 0.46, 10.11, WHITE)
    d.box(1.53, 7.78, -3.53, 17.93, 0.13, 10.0, TIMBER)
    for j in range(11):
        d.box(5.81 + j * 0.35, 4.54, 0.49, 0.132, 3.38, 0.78, "ad693c", "wood")
    # Thin black rail with slender metal uprights.
    for i in range(19):
        d.box(-6.91 + i * 0.95, 4.5, 2.18, 0.045, 1.06, 0.045, TRIM)
    for y in (4.71, 4.99, 5.26, 5.52):
        d.box(1.62, y, 2.18, 17.23, 0.045, 0.055, TRIM)
    d.box(-1.67, 8.36, -4.99, 8.9, 0.183, 3.99, "273d4a", "solar")
    d.box(6.13, 8.36, -6.68, 3.21, 1.02, 2.93, STONE)
    d.box(6.13, 9.38, -6.68, 3.38, 0.19, 3.09, IVORY)
    for j in range(15):
        d.box(-12.12 + j * 0.34, 4.54, -3.16, 0.16, 0.27, 9.62, "ae7444")
    # Pool, steps and sun deck.
    d.box(5.18, 0.26, 6.25, 14.86, 0.13, 5.67, "ede6d2", "paver")
    d.box(5.18, 0.39, 6.25, 14.18, 0.03, 5.07, WATER)
    for i in range(4):
        d.box(
            -1.59 + i * 0.46, 0.422, 6.3, 0.402, 0.02, 3.94, ["b7e3dc", "8dd9d5", "7ccfd2", "66cacf"][i]
        )
    for z in (6.5, 8.0):
        d.box(-4.64, 0.38, z, 2.4, 0.24, 0.82, "906033")
        d.box(-4.67, 0.62, z, 2.37, 0.14, 0.83, IVORY)
        d.box(-5.34, 0.751, z, 0.76, 0.1, 0.76, IVORY)
    for x in [-12.78, 13.54]:
        for j in range(4):
            d.box(x, 0, -6 + j * 4.4, 0.27, 0.77, 3.8, STONE)
            d.bushes(x, -6 + j * 4.4, 1, 0.86)
    for i in range(12):
        d.box(-13.51, 0.19, 2.72 + i * 0.63, 0.33, 0.26, 0.43, IVORY)
    for x, z, h in [
        (-12.64, -8.7, 6.01),
        (-9.66, -8.62, 5.29),
        (12.5, -7.9, 6.52),
        (12.82, -3.01, 5.54),
        (-11.98, 8.88, 4.58),
        (12.82, 9.22, 4.82),
    ]:
        d.tree(x, z, h, "72924a", 0.15)
    d.bushes(-8.10, 9.37, 5.91, 0.84)
    d.bushes(6.33, 10.12, 10.39, 0.78)
    d.bushes(-1.3, -10.33, 19.72, 0.83)
    d.car(-9.17, 5.3, "eee8dc", math.pi, 0.212)
    d.box(4.89, 0.4, 2.1, 3.79, 0.38, 0.97, IVORY)
    d.box(4.92, 0.75, 1.76, 3.79, 0.45, 0.32, "ba9c77")
    for x in (-1.99, 9.78):
        d.tube(x, 0.43, 1.62, 0.33, 0.59, "a68a66", r2=0.48)
        d.crown((x, 1.37, 1.61), (0.57, 0.64, 0.55), "728844", 280)
    return d
