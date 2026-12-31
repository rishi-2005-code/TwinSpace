"""Northline Works, a fictional waterfront machine hall with a later office wing."""

import math

from .geometry import Drawing

BRICK = ("c86b44", "brick")
RED = ("a94d2f", "brick")
GLASS = ("344c5e", "glass")
ZINC = ("a9b1b5", "steel")
TRIM = "39454d"
FRAME = "293035"
YELLOW = "fab62c"
SILL = "c8bdab"
PALE = "dbd9d0"
DARK = ("454b4e", "panel")
CHROME = ("b9bdbd", "metal")


def window(d, x, z, y, w, h, p=3, q=4, frame=FRAME):
    d.box(x, y - 0.08, z - 0.03, w + 0.28, h + 0.22, 0.16, frame)
    d.box(x, y, z + 0.061, w, h, 0.08, GLASS)
    for i in range(p + 1):
        d.box(
            x - w / 2 + w * i / p,
            y - 0.01,
            z + 0.138,
            0.07 if i % 3 == 0 else 0.038,
            h + 0.01,
            0.066,
            frame,
        )
    for j in range(1, q):
        d.box(x, y + h * j / q, z + 0.132, w, 0.07 if j == 2 else 0.034, 0.055, frame)
    d.box(x, y - 0.17, z + 0.085, w + 0.49, 0.15, 0.38, SILL)
    d.box(x, y + h + 0.1, z + 0.072, w + 0.38, 0.14, 0.22, RED)


def gable(d, center):
    # Repeated ridge roof, raised seams, two bands of roof lights and ridge vents.
    for end in (7, -12):
        d.patch(
            [[center - 4.35, 8.65, end], [center + 4.35, 8.65, end], [center, 11.72, end]],
            BRICK,
            normal=(0, 0, end),
        )
        d.box(center, 8.3, end, 8.77, 0.16, 0.26, RED)
        d.box(center, 9.37, end, 2.25, 0.85, 0.2, "364047", "rib")
        for i in (-1, 0, 1):
            d.box(center + 0.74 * i, 9.35, end, 0.05, 0.95, 0.27, FRAME)
    for side in (-1, 1):

        def level(t):
            return 11.79 - 2.98 * t

        material = ZINC
        outer = center + side * 4.43
        d.patch(
            [
                (center, level(0), -12.25),
                (outer, level(1), -12.25),
                (outer, level(1), 7.25),
                (center, level(0), 7.25),
            ],
            material,
            normal=[0, 1, 0],
        )
        for i in range(27):
            z = -12.22 + i * 0.747
            d.beam((center, 11.81, z), (outer, 8.82, z), 0.04, 0.047, "778287")
        for z0, z1 in [(-10.8, -4.0), (-2.25, 4.8)]:

            def plane(t1, t2, off, lo, hi, mat, side=side):
                d.patch(
                    [
                        [center + side * 4.43 * t, level(t) + off, z]
                        for t, z in ((t1, lo), (t2, lo), (t2, hi), (t1, hi))
                    ],
                    mat,
                    normal=(0, 1, 0),
                )

            plane(0.235, 0.615, 0.10, z0 - 0.11, z1 + 0.11, TRIM)
            plane(0.254, 0.595, 0.13, z0, z1, ("415967", "glass"))
            for j in range(1, 7):
                z = z0 + (z1 - z0) * j / 7
                plane(0.24, 0.61, 0.153, z - 0.035, z + 0.035, "96a1a4")
            plane(0.409, 0.43, 0.162, z0, z1, "798990")
        for z in (-12.28, 7.28):
            d.beam((center, 11.8, z), (center + side * 4.52, 8.78, z), 0.21, 0.24, "505b61")
        d.box(center + side * 4.42, 8.64, -2.5, 0.24, 0.24, 19.8, "425057")
    d.box(center, 11.77, -2.5, 0.29, 0.15, 19.8, "68747b")
    for z in (-9.7, -1, 4.2):
        d.box(center, 11.87, z, 0.96, 0.38, 2.7, "465058", "rib")
        d.box(center, 12.25, z, 1.23, 0.14, 2.97, "9caaae")


def fans(d, x, z, y, n=3):
    d.box(x, y, z, 2.7 * n, 0.24, 2.65, "4c565b")
    d.box(x, y + 0.24, z, 2.64 * n, 1.05, 2.54, "adbac1", "rib")
    d.box(x, y + 1.29, z, 2.69 * n, 0.11, 2.63, "d7ddde")
    for i in range(n):
        a = x + 2.65 * (i - (n - 1) / 2)
        d.tube(a, y + 1.38, z, 0.96, 0.22, "707a80")
        d.tube(a, y + 1.607, z, 0.88, 0.01, "242c30")
        for j in range(4):
            t = j * math.pi / 4
            dx, dz = math.cos(t) * 0.83, math.sin(t) * 0.83
            d.beam((a - dx, y + 1.644, z - dz), (a + dx, y + 1.644, z + dz), 0.1, 0.033, "566169")
        d.tube(a, y + 1.67, z, 0.25, 0.1, "a4adae")
        for s in [-1, 1]:
            d.box(a, y + 0.49, z + s * 1.28, 2.31, 0.61, 0.095, TRIM, "rib")


def chimney(d, x, z):
    d.tube(x, 0.01, z, 1.65, 3, RED, sides=30, r2=1.57)
    d.tube(x, 3, z, 1.5, 18.4, BRICK, sides=32, r2=0.98, caps=False)
    for y in (3.1, 3.34, 6.5, 10, 13.5, 17, 19.9, 20.35, 20.65, 21.1):
        r = 1.56 - (y - 3) * 0.028
        d.tube(x, y, z, r, 0.12 if y < 19 else 0.21, TRIM if y < 19 else RED, sides=32, caps=False)
    d.tube(x, 21.4, z, 1.23, 0.36, "8c432d", sides=32)
    d.tube(x, 21.76, z, 1.16, 0.07, "64524a", sides=32)
    d.tube(x, 21.831, z, 1.015, 0.002, "16191a", sides=32)
    for dx in [-0.25, 0.25]:
        d.pipe([x + dx, 6, z + 1.58], [x + dx, 21.9, z + 1.31], 0.031, "252a2d", sides=5, caps=False)
    for j in range(36):
        d.box(x, 6 + j * 0.44, z + 1.58 - j * 0.0075, 0.54, 0.049, 0.058, "383f44")


def office(d):
    x, z = -12, 9.63
    # Ribbon glass, deep reveals and aluminium spandrels.
    d.box(x, 0, z, 16.8, 6.52, 5.9, GLASS)
    for level in (0.04, 3.28, 6.46):
        d.box(x, level, z, 17.05, 0.26 if level < 6 else 0.52, 6.24, PALE)
        d.box(x, level + 0.24, z, 17.06, 0.08, 6.27, TRIM)
    for i in range(13):
        d.box(-20.4 + i * 1.4, 0.28, 12.65, 0.105 if i % 3 else 0.225, 6.24, 0.27, FRAME)
    for i in range(5):
        for side in [-20.48, -3.54]:
            d.box(side, 0.24, 6.67 + i * 1.47, 0.18, 6.23, 0.11, TRIM)
    for y in [2.5, 5.78]:
        d.box(x, y, 12.64, 16.75, 0.075, 0.2, FRAME)
        d.box(x, y, z, 17, 0.10, 6.05, FRAME)
    d.box(-8.51, 0.01, 12.86, 4.42, 3.28, 0.62, TRIM)
    d.box(-8.51, 0.1, 13.2, 3.99, 2.97, 0.2, "36474e", "glass")
    for i in [-1, 0, 1]:
        d.box(-8.51 + i * 1.09, 0.1, 13.32, 0.07, 2.94, 0.14, "b2bec2")
    d.box(-8.51, 3.21, 13.53, 5.15, 0.22, 2.35, "50595d")
    d.box(-8.51, 0.03, 13.42, 5.32, 0.13, 2.61, "a7aaa5")
    d.box(-8.51, 0.02, 14.45, 5.62, 0.064, 1.24, PALE)
    d.box(-12.02, 6.35, 12.82, 17.06, 0.88, 0.17, "27323a")
    lettering(d, "NORTHLINE", -12.38, 6.53, 12.918, 0.53)
    for j in range(3):
        a = -15.94 + j * 0.25
        d.beam((a, 6.52, 12.94), (a + 0.26, 7.06, 12.94), 0.08, 0.135, "e8782c")
    d.box(x, 6.99, z, 16.27, 0.06, 5.52, "939696", "gravel")
    for sign in (-1, 1):
        d.box(x, 6.98, z + sign * 2.99, 16.94, 0.32, 0.19, PALE)
        d.box(x + sign * 8.35, 6.98, z, 0.21, 0.32, 6.16, PALE)
    fans(d, -16.83, 9.6, 7.08, 2)
    d.box(-10.4, 7.23, 8.79, 7.66, 0.62, 0.95, CHROME)
    for i in range(8):
        d.box(-13.8 + i * 0.91, 7.18, 8.79, 0.076, 0.73, 1.02, "68777c")
    d.box(-6.74, 7.13, 9.11, 1.53, 1.45, 1.74, "adbac0", "panel")
    d.box(-6.74, 8.58, 9.11, 1.7, 0.14, 1.86, "d5d4cb")


def silos(d):
    for x in [9.7, 13.8, 17.9]:
        z = -11.75
        d.tube(x, 0.03, z, 1.89, 0.5, TRIM, sides=28)
        d.tube(x, 0.52, z, 1.8, 11.6, ("d3d6d3", "metal"), sides=30)
        d.tube(x, 12.12, z, 1.83, 0.68, "bdc6c7", sides=30, r2=0.74)
        d.tube(x, 12.79, z, 0.57, 0.51, "819093")
        for y in (1.11, 4.26, 7.41, 10.56, 12.04):
            d.tube(x, y, z, 1.852, 0.105, "99a2a5", sides=28, caps=False)
        d.pipe([x, 12.24, z + 1.91], [x, 13.69, z + 1.91], 0.125, TRIM)
        d.pipe([x, 13.69, z + 1.91], [x, 13.69, z], 0.125, TRIM)
    d.box(13.8, 12.32, -9.72, 10.86, 0.24, 0.93, "77878d")
    for j in range(10):
        d.box(8.5 + j * 1.17, 12.54, -9.24, 0.066, 1.04, 0.064, YELLOW)
    for y in (13.03, 13.56):
        d.box(13.78, y, -9.24, 10.74, 0.067, 0.072, YELLOW)
    for x in (18.4, 18.99):
        d.box(x, 6.6, -9.21, 0.064, 6.92, 0.086, TRIM)
    for j in range(16):
        d.box(18.7, 6.66 + j * 0.397, -9.19, 0.63, 0.05, 0.066, TRIM)


def dock(d):
    d.box(12.96, 0, -0.55, 11.84, 6.48, 16.1, DARK)
    d.box(12.96, 6.48, -0.55, 12.1, 0.27, 16.3, "9aa6a8")
    d.box(12.96, 6.74, -0.55, 11.69, 0.04, 15.86, "858e91", "gravel")
    for x in (7.08, 18.87):
        d.box(x, 6.76, -0.55, 0.18, 0.44, 16.18, TRIM)
    for z in (-8.56, 7.46):
        d.box(12.96, 6.76, z, 12.07, 0.44, 0.21, TRIM)
    fans(d, 13.7, -4.56, 6.81)
    d.box(11.42, 6.85, 1.82, 1.48, 0.88, 9.65, CHROME)
    for z in range(-2, 7):
        d.box(11.42, 6.86, z, 1.53, 0.92, 0.083, "6c7a80")
    d.box(9.86, 6.84, 5.4, 2.32, 0.91, 1.42, CHROME)
    d.box(15.54, 6.91, 2.55, 3.93, 0.24, 6.63, "1e3945", "solar")
    for x in (8.26, 12.73, 17.12):
        d.box(x, 0, 7.56, 0.22, 6.42, 0.29, TRIM)
    window(d, 13.0, 7.59, 3.61, 9.69, 1.83, 8, 2, FRAME)
    d.box(13.5, 0, 7.6, 1.7, 2.7, 0.34, FRAME)
    d.box(13.5, 0.04, 7.81, 1.51, 2.5, 0.11, "bd5421")
    d.box(13.5, 1.24, 7.89, 1.18, 0.96, 0.06, GLASS)
    d.box(13.5, 2.76, 8.11, 2.39, 0.14, 1.46, SILL)
    d.box(19, 5.07, -0.55, 0.41, 0.21, 16.16, "d3682c")
    d.box(19.46, 4.89, -0.55, 1.42, 0.18, 16.43, "79888f")
    for z in [-5.9, -0.57, 4.8]:
        d.box(18.9, 0.03, z, 0.34, 4.76, 4.36, "25292b")
        d.box(19.102, 0.17, z, 0.06, 4.21, 3.86, "b9bcb9", "rib")
        for off in (-1.26, -0.44, 0.44, 1.26):
            d.box(19.169, 2.82, z + off, 0.08, 0.49, 0.74, FRAME)
        for sign in (-1, 1):
            d.tube(19.57, 0.01, z + sign * 2.1, 0.105, 1.01, YELLOW, sides=7)
            d.tube(19.57, 0.75, z + sign * 2.1, 0.106, 0.18, FRAME, sides=7, caps=False)
            d.strip(19.36, z + sign * 2.23, 23.87, z + sign * 2.23, 0.135, "ecd494")
        d.box(19.158, 3.91, z, 0.08, 0.11, 3.87, "c4c2b9")
        d.origin(18.91, 0, z, math.pi / 2)
        lettering(d, {-5.9: "03", -0.57: "02", 4.8: "01"}[z], 0, 5.47, 0.036, 0.66)
        d.origin()
    for z in (-8.19, -2.91, 2.41, 7.17):
        d.box(19.02, 0.03, z, 0.22, 4.82, 0.17, "596469")
    for j in range(5):
        d.box(8.05 + j * 0.18, 0, 7.63, 0.092, 6.38, 0.17, "c65c26")


def grounds(d):
    d.box(0, -0.5, 0, 49, 0.48, 35.2, "9a9993", "concrete")
    d.box(0, -0.08, 0, 48.94, 0.08, 35.12, "a7a6a1", "concrete", sides="fbrlt")
    d.box(0, -0.51, 0, 48.61, 0.092, 34.88, "626363")
    d.box(-12.3, 0, 10.51, 17.7, 0.16, 6.54, "d4d0c4", "paver")
    d.box(-22.16, 0.012, 0, 3.47, 0.14, 32.9, "c3c1b6", "paver")
    for i in range(12):
        d.strip(23.36 - 4.03 * i, 15.93, 21.24 - 4.03 * i, 15.93, 0.121, "f6f5e9")
    for j in range(7):
        d.strip(-1.85 + j * 1.2, 7.85, -0.46 + j * 1.2, 9.12, 0.109, "f7cd62")
    d.strip(-2.24, 9.21, 7.61, 9.21, 0.119, "f4c254")
    d.strip(7.6, 9.18, 7.6, 7.61, 0.119, "f4c254")
    for i in range(4):
        d.strip(10.6 + i * 2.89, 9.06, 10.6 + i * 2.89, 14.92, 0.112, "f1f0e9")
    d.strip(10.6, 9.06, 19.3, 9.06, 0.105, "f1f0e9")
    d.car(11.97, 11.83, "283643", 0)
    d.car(17.79, 11.93, "e7e6e1", math.pi)
    d.car(-22.04, -0.2, "acb1ae", 0, 0.17)
    for x, z, w in [
        (-16.71, 14.49, 8.69),
        (-4.07, 14.14, 2.29),
        (21.93, 11.91, 3.79),
        (-21.99, -11.63, 3.12),
    ]:
        d.box(x, 0, z, w, 0.32, 1.69, PALE)
        d.box(x, 0.32, z, w - 0.3, 0.04, 1.46, "65703f", "grass")
        d.bushes(x, z, w - 0.41, 1, 0.32)
    for x, z, h, color in [
        (-20.1, 14.56, 5.83, "6c903f"),
        (-13.01, 14.32, 4.5, "89a44d"),
        (-22, -10.7, 6.4, "789634"),
        (22, 12.05, 5.1, "769941"),
        (20.72, -14.93, 6.65, "76934b"),
        (-8.15, -15.29, 5.79, "658c43"),
    ]:
        d.tree(x, z, h, color)
    for x, z in [(22.7, 8.4), (-20.84, 10.23), (22.61, -8.57)]:
        d.tube(x, 0.02, z, 0.082, 5.87, "454d51", sides=6)
        d.box(x - 0.26, 5.87, z, 0.68, 0.085, 0.08, "454d51")
        d.box(x - 0.66, 5.83, z, 0.6, 0.14, 0.25, "485055")
    for x in [-11, -10, -9, -8, -7, -6]:
        d.strip(x, 15.19, x, 17.51, 0.51, "f2f1de")
    for pos in [-12.0, 10.0, -2.0]:
        d.box(pos, 0.02, 17.4, 4.76, 0.16, 0.33, "deded9")
    # Packing cases by the delivery doors
    for x, z, h in [(7.95, 10.44, 2), (9.31, 10.34, 1), (8.22, 11.54, 1)]:
        for j in range(h):
            d.box(x, j * 1.13, z, 1.18, 0.16, 0.97, "936443")
            d.box(x, j * 1.13 + 0.16, z, 1.08, 0.94, 0.91, "bb8954", "wood")
            for s in (-0.36, 0.36):
                d.box(x + s, j * 1.13 + 0.16, z, 0.048, 0.97, 0.928, "5c4939")


def generate():
    d = Drawing()
    grounds(d)
    d.box(-6, 0, -2.5, 26, 8.86, 19, BRICK, sides="fbrl")
    d.box(-6, 0.01, -2.5, 26.19, 0.65, 19.18, "928174", "concrete")
    for i in range(3):
        center = -19 + (i + 0.5) * 26 / 3
        gable(d, center)
        for sign in [-1, 1]:
            x = center + sign * 2.01
            d.origin(0, 0, -12.13, math.pi)
            window(d, -x, 0, 1.08, 2.91, 6.36, 4, 6)
            d.origin()
            if i < 2:
                window(d, x, 7.13, 2.1, 2.94, 5.89, 4, 5)
            else:
                window(d, x, 7.13, 5.43, 3.17, 2.46, 4, 2)
        for x in [center - 4.33, center + 4.33]:
            for z in [7.11, -12.12]:
                d.box(x, 0, z, 0.71, 8.95, 0.42, RED)
                d.box(x, 8.84, z, 0.84, 0.19, 0.58, SILL)
            d.pipe((x + 0.44, 8.79, 7.36), (x + 0.44, 0.39, 7.36), 0.1, TRIM, sides=7)
    d.box(2.75, 0.05, 7.12, 6.34, 5.08, 0.4, FRAME)
    d.box(2.75, 0.09, 7.36, 5.86, 4.62, 0.16, "778285", "rib")
    for j in range(6):
        d.box(0.45 + j * 0.91, 3.03, 7.46, 0.74, 0.61, 0.07, "232f31")
    d.box(2.75, 4.89, 7.84, 7.53, 0.16, 1.56, TRIM)
    for x in (-0.68, 6.21):
        d.tube(x, 0.06, 8.14, 0.123, 1.05, YELLOW)
    d.origin(-19, 0, 0, -math.pi / 2)
    for i in range(6):
        window(d, -10.4 + i * 3.15, 0.051, 1.06, 2.23, 6.72, 3, 6)
    d.origin()
    dock(d)
    office(d)
    chimney(d, -17.35, -14.21)
    silos(d)
    forklift(d)
    return d


def lettering(d, text, x, y, z, h):
    # Single-stroke lettering for signs on the model.
    glyphs = {
        "N": "06004640",
        "O": "0600404606",
        "R": "06004043032346",
        "T": "0040 2026",
        "H": "0006 0343 4046",
        "L": "000646",
        "I": "0040 2026 0646",
        "E": "40000646 0343",
        "0": "0600404606",
        "1": "012026 0646",
        "2": "004043030646",
        "3": "00404606 0343",
    }
    for j, ch in enumerate(text):
        start = x + (j - len(text) / 2) * h * 1.02
        for sequence in glyphs[ch].split():
            pts = [
                (start + int(sequence[i]) * h * 0.157, y + h * (1 - int(sequence[i + 1]) / 6), z)
                for i in range(0, len(sequence), 2)
            ]
            for a, b in zip(pts, pts[1:], strict=False):
                d.beam(a, b, 0.052, 0.10, "fffbee")


def forklift(d):
    d.origin(4.63, 0.02, 12.15, 1.13)
    d.box(0, 0.22, 0, 1.46, 0.8, 2.37, "ea831a")
    d.box(0, 0.98, -0.61, 1.46, 0.28, 1.19, "fb9c20")
    d.box(0, 1, 0.33, 0.74, 0.26, 0.61, FRAME)
    d.box(0, 1.18, 0.04, 0.74, 0.65, 0.13, FRAME)
    d.box(0, 2.31, 0.29, 1.49, 0.135, 1.29, TRIM)
    for sign in (-1, 1):
        for z in (-0.29, 0.84):
            d.box(0.62 * sign, 0.89, z, 0.081, 1.44, 0.09, FRAME)
        for z in (-0.69, 0.77):
            d.pipe([sign * 0.52, 0.354, z], [sign * 0.801, 0.354, z], 0.351, "23292c", sides=12)
            d.pipe([sign * 0.805, 0.354, z], [sign * 0.82, 0.354, z], 0.174, "9b9789", sides=8)
        d.box(sign * 0.45, 0.15, 1.27, 0.128, 2.53, 0.119, TRIM)
        d.box(sign * 0.45, 0.155, 1.9, 0.124, 0.084, 1.34, TRIM)
    for y in (0.67, 1.18, 2.34):
        d.box(0, y, 1.27, 1.11, 0.123, 0.11, FRAME)
    d.tube(0.42, 2.46, 0.4, 0.104, 0.174, "ee7f17")
    d.origin()
