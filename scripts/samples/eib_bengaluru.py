"""Energy Institute Bengaluru (RGIPT). A compact, estimated campus study.

The entrance and Block A facade use public photographs as visual references.
Paths, landscape, building placement, further residences and laboratory wing
are interpretation. See docs/CAMPUSES.md.
"""

from math import cos, pi, sin, tau

from .campus import CHALK, CURB, PAVING, Campus

OCHRE = ("e9c4a7", "concrete")
BLUSH = ("f5dfc5", "concrete")
SILL = "79463b"
GOLD = "ebbc5e"
BLUE = ("124273", "glass")
STONE = ("c59c71", "tile")
FRAME = "774f43"


def portico(d):
    # White fluted columns with flaring stepped capitals.
    for x in [-7.6, -3.8, 0, 3.8, 7.6]:
        z = 5.6
        d.box(x, 0.44, z, 1.04, 0.49, 1.04, CHALK)
        for y, w, h in [(0.93, 0.49, 0.18), (1.11, 0.43, 0.17), (7.45, 0.42, 0.095)]:
            d.tube(x, y, z, w, h, CHALK, sides=12)
        d.tube(x, 1.28, z, 0.361, 6.19, CHALK, sides=18, r2=0.328, caps=False)
        for j in range(12):
            a = j * tau / 12
            d.pipe(
                (x + 0.354 * sin(a), 1.27, z + 0.354 * cos(a)),
                (x + 0.321 * sin(a), 7.45, z + 0.321 * cos(a)),
                0.026,
                "f3ead9",
                sides=4,
                caps=False,
            )
        d.tube(x, 7.52, z, 0.377, 0.62, GOLD, sides=12, r2=0.56)
        d.tube(x, 7.57, z, 0.47, 0.09, "d69734", sides=12)
        d.box(x, 8.14, z, 1.2, 0.21, 1.2, GOLD)
        d.box(x, 8.35, z, 1.28, 0.12, 1.28, "fbda8c")
        for j in range(8):
            t = tau * j / 8
            d.pipe(
                (x + 0.37 * sin(t), 7.58, z + 0.37 * cos(t)),
                (x + 0.58 * sin(t), 8.09, z + 0.58 * cos(t)),
                0.04,
                "ffce65",
                sides=5,
                r2=0.08,
                caps=False,
            )
    d.box(0, 8.44, 3, 17.28, 0.77, 6.67, BLUSH)
    for i in range(3):
        d.box(0, 9.21 + i * 0.128, 3, 17.31 + 0.21 * i, 0.13, 6.86 + 0.18 * i, CHALK)
    d.box(0, 9.61, 3, 16.86, 1.13, 6.32, "865044", "wood")
    for z, dir in [(6.16, 1), (-0.16, -1)]:
        d.patch(
            [(-8.43, 10.74, z), (8.43, 10.74, z), (0, 12.78, z)], "865044", "wood", normal=(0, 0, dir)
        )
    for sign in (-1, 1):
        d.patch(
            [
                (0, 12.78, -0.16),
                (0, 12.78, 6.16),
                (sign * 8.43, 10.74, 6.16),
                (sign * 8.43, 10.74, -0.16),
            ],
            "925444",
            "tile",
            normal=(0, 1, 0),
        )
        d.beam((0, 12.82, 6.21), (sign * 8.64, 10.74, 6.21), 0.36, 0.22, CHALK)
        d.beam((0, 12.98, 6.21), (sign * 8.73, 10.86, 6.21), 0.40, 0.08, "dbbfa2")
    d.text("ENERGY INSTITUTE BENGALURU", 0, 10.39, 6.19, 0.509, "ffdfa4")
    d.text("RGIPT", 0, 9.77, 6.19, 0.35, CHALK)
    d.pipe((0, 11.62, 6.16), (0, 11.62, 6.27), 0.52, CHALK, sides=20)
    d.pipe((0, 11.62, 6.27), (0, 11.62, 6.29), 0.408, "246f60", sides=20)
    d.text("EIB", 0, 11.531, 6.318, 0.172, "fff3cf")
    for x in [-5.7, -1.9, 1.9, 5.7]:
        for z in [1, 2.9, 4.8]:
            d.box(x, 8.418, z, 0.55, 0.044, 0.51, "fffbe8")


def main_building(d):
    d.box(0, 0.09, -7, 52, 9.37, 14, BLUSH, sides="frlb")
    d.roof(0, -7, 9.46, 52, 14, BLUSH)
    for j in range(4):
        d.box(0, 0.07 + 0.1 * j, 4.1, 18.7 - j * 0.45, 0.1, 9.68 - j * 0.82, CURB)
    for s in [-1, 1]:
        d.box(s * 22.36, 0.01, -7, 7.7, 10.14, 14.7, STONE, sides="flrb")
        d.roof(s * 22.36, -7, 10.15, 7.7, 14.7, STONE)
        for j in range(3):
            d.box(s * (8.6 + j * 4.62), 0.09, 0.145, 0.35, 9.42, 0.33, CHALK)
        for y in (4.29, 8.48):
            d.box(13.4 * s, y, 0.22, 10.63, 0.18, 0.72, SILL)
            d.box(13.4 * s, y - 0.17, 0.22, 10.63, 0.17, 0.72, BLUSH)
            d.box(22.36 * s, y, 0.426, 7.91, 0.14, 0.45, "8b6350")
        for row in (0, 1):
            for j in range(2):
                d.glass(s * (10.92 + j * 4.62), 1.15 + 4.21 * row, 0.09, 4.13, 2.56, 5, 3, FRAME)
            d.glass(22.4 * s, 1.06 + 4.21 * row, 0.421, 5.4, 2.76, 6, 3, FRAME)
        d.box(s * 3.84, 0.46, 0.09, 7.59, 8.4, 0.28, STONE)
        d.glass(s * 5.25, 1.22, 0.25, 2.89, 2.03, 3, 2, FRAME)
        d.glass(s * 5.25, 5.33, 0.25, 2.89, 2.03, 3, 2, FRAME)
        d.glass(s * 1.9, 5.33, 0.25, 2.8, 2.03, 3, 2, FRAME)
        # Two doors on either side of the central column have a clear approach.
        d.double_door(s * 1.9, 0.26, 0.5, 3.41, FRAME)
        d.box(s * 1.9, 3.72, 0.333, 3.6, 0.53, 0.15, SILL)
        d.text("LIBRARY" if s == -1 else "IT LAB", s * 1.9, 3.84, 0.43, 0.261, CHALK)
        d.origin(s * 26.21, 0, -7, s * pi / 2)
        for row in range(2):
            for j in (-1, 0, 1):
                d.glass(j * 4.35, 1.11 + row * 4.32, 0.06, 3.24, 2.72, 4, 2, FRAME)
        d.origin()
    d.origin(0, 0, -14.41, pi)
    for row in range(2):
        for col in range(-5, 6):
            d.glass(col * 4.52, 1.12 + row * 4.26, 0.05, 3.16, 2.48, 3, 2, FRAME)
    d.origin()
    portico(d)


def hostel(d, x, z, angle, name, panels=6):
    # A deep, grounded verandah with individual bays, open railings, a
    # projecting blue stair landing and darker reveals at the two ends.
    d.origin(x, 0, z, angle)
    half = panels * 2.39 + 9.9
    wing = panels * 2.39
    d.box(0, 0.05, -7, half * 2, 13.15, 11, OCHRE, sides="frlb")
    d.roof(0, -7, 13.2, half * 2, 11, SILL)
    for s in [-1, 1]:
        cx = s * (wing * 0.5 + 5.15)
        for i in range(4):
            y = 0.18 + 3.21 * i
            d.box(cx, y, -0.68, wing, 0.21, 1.88, BLUSH)
            d.box(cx, y, 0.251, wing, 0.106, 0.094, SILL)
            for j in range(panels):
                a = s * (6.34 + j * 2.39)
                d.glass(a, y + 0.38, -1.42, 1.68, 2.12, 2, 1, CHALK, ("4c6870", "glass"))
            for y1 in (y + 0.25, y + 1.18):
                d.box(cx, y1, 0.048, wing, 0.067, 0.062, CHALK, sides="fbt")
            for j in range(1, panels * 6):
                if j % 6:
                    d.box(
                        s * (5.15 + j * 2.39 / 6),
                        y + 0.25,
                        0.055,
                        0.037,
                        0.93,
                        0.055,
                        "e3ddd6",
                        sides="frl",
                    )
        for j in range(panels + 1):
            d.box(s * (5.15 + j * 2.39), 0.065, 0.02, 0.176, 12.94, 0.245, CHALK)
        d.box(cx, 12.91, -0.8, wing, 0.28, 2.21, CHALK)
        d.box(cx, 13.19, -0.8, wing, 1.02, 2.21, OCHRE)
        for y in (13.08, 14.18):
            d.box(cx, y, 0.32, wing, 0.077, 0.15, SILL)
        d.box(s * (half - 2.4), 0.04, -1.46, 4.88, 13.6, 2.72, BLUSH)
        d.box(s * (half - 0.2), 0, -0.38, 0.48, 13.92, 2.13, STONE)
        d.box(s * (half - 2.59), 13.63, -0.3, 5.31, 0.51, 2.2, STONE)
        d.box(s * (half - 2.36), 13.31, -3.21, 4.27, 2.51, 4.45, BLUSH)
        d.glass(s * (half - 2.36), 14.38, -0.97, 2.5, 0.67, 3, 1, FRAME)
        for row in range(4):
            d.glass(s * (half - 2.4), 1.24 + 3.2 * row, -0.04, 2.56, 0.79, 3, 1, FRAME)
    d.box(0, 3.24, -0.57, 10.33, 11.83, 2.61, OCHRE)
    d.box(0, 3.24, 1.32, 8, 6.98, 3.03, OCHRE)
    d.box(0, 14.94, -0.56, 10.57, 0.22, 2.82, SILL)
    for s in (-1, 1):
        d.box(s * 3.69, 0.05, 2.45, 0.69, 3.34, 0.83, BLUSH)
        d.box(s * 4.54, 0.05, 0, 1.23, 9.62, 1.47, OCHRE)
        d.box(s * 3.86, 3.26, 2.95, 0.28, 6.97, 0.38, SILL)
        d.glass(s * 2.48, 11.03, 0.77, 1.55, 1.24, 2, 2, FRAME)
        d.glass(s * 2.48, 13.05, 0.77, 1.55, 1.24, 2, 2, FRAME)
    for y in (3.27, 6.55, 9.98):
        d.box(0, y, 2.92, 8.07, 0.32, 0.49, SILL)
    for y in (3.84, 7.28):
        d.glass(0, y, 2.93, 6.5, 2.13, 5, 1, "473d42", BLUE)
    d.box(0, 6.39, 3.21, 5.12, 0.85, 0.12, "54352c")
    d.text(name, 0, 6.62, 3.29, 0.343, "ffe3ae")
    d.double_door(0, -1.32, 0.153, 3.91, FRAME)
    d.pad(0, 1.86, 8.1, 7.21, PAVING, 0.142)
    for side in (-1, 1):
        d.origin(
            x + side * half * cos(angle) - 7 * sin(angle),
            0,
            z - side * half * sin(angle) - 7 * cos(angle),
            angle + side * pi / 2,
        )
        for j in range(4):
            d.glass(0, 1.36 + j * 3.15, 0.062, 3.12, 1.08, 4, 1, FRAME)
        for a in (-2.76, 2.76):
            d.box(a, 0.1, 0.05, 0.2, 13.18, 0.24, STONE)
    # Rear windows and stair towers are estimates, visible from the perimeter.
    d.origin(x - 12.54 * sin(angle), 0, z - 12.54 * cos(angle), angle + pi)
    for row in range(4):
        for j in range(-panels, panels + 1):
            d.glass(j * 3.43, row * 3.18 + 0.94, 0.04, 1.64, 1.77, 2, 1, FRAME)
    d.origin()


def laboratories(d):
    # Interpretation of an energy teaching wing. The laboratory names are
    # documented, but the exact block and its envelope are not established.
    d.origin(-39, 0, 8, pi / 2)
    d.box(0, 0.03, -6.5, 42, 8.73, 13, BLUSH, sides="flrb")
    d.roof(0, -6.5, 8.76, 42, 13, OCHRE)
    for x in [-19, -14, -4.5, 4.5, 14, 19]:
        for row in [0, 1]:
            d.glass(x, 1 + row * 4.27, 0.11, 3.53, 2.55, 4, 3, FRAME)
    for s in [-1, 1]:
        x = 9.25 * s
        d.box(x, 0.02, 0.21, 5.17, 9.71, 0.86, STONE)
        d.double_door(x, 0.7, 0.145, 3.68, FRAME)
        d.glass(x, 4.84, 0.69, 3.71, 3.06, 4, 3, FRAME, BLUE)
        d.box(x, 3.35, 1.27, 7.88, 0.77, 2.62, SILL)
        d.text("RENEWABLE ENERGY LAB" if s == -1 else "EV TECHNOLOGY LAB", x, 3.56, 2.61, 0.356, CHALK)
        d.pad(x, 3.31, 6.43, 6.22, PAVING, 0.144)
        d.box(x, 9.73, 0.21, 5.36, 0.17, 0.94, CHALK)
    for x in [-16.5, -6.48, -2.44, 2.44, 6.48, 16.5]:
        d.box(x, 0, 0.09, 0.41, 8.93, 0.32, OCHRE)
    d.box(0, 0.05, 0.27, 4.74, 9.5, 0.64, SILL)
    for row in range(2):
        d.glass(0, 0.86 + row * 4.15, 0.62, 3.84, 3.61, 4, 4, CHALK, BLUE)
    for x in [-14.52, -4.5, 4.5, 14.52]:
        d.box(x, 3.97, 0.31, 11.51 if abs(x) > 5 else 4.32, 0.13, 0.89, BLUSH)
    for s in (-1, 1):
        d.origin(-45.5, 0, 8 + s * 21, 0 if s > 0 else pi)
        for row in range(2):
            for j in (-1, 0, 1):
                d.glass(j * 3.88, 1.34 + row * 4.17, 0.075, 2.69, 2.06, 3, 2, FRAME)
        d.box(0, 4.08, 0.19, 12.8, 0.12, 0.42, SILL)
    d.origin(-52, 0, 8, -pi / 2)
    for row in (0, 1):
        for col in range(-3, 4):
            d.glass(col * 5.85, row * 4.21 + 1.1, 0.071, 3.66, 2.12, 3, 2, FRAME)
    d.origin(-39, 0, 8, pi / 2)
    for row in range(2):
        for col in range(12):
            x = -18.35 + col * 3.33
            z = -10.38 + row * 5.26
            for side in [-1, 1]:
                d.box(x + side * 1.21, 8.88, z - 0.67, 0.084, 0.68, 0.098, "707674")
            d.patch(
                [
                    (x - 1.61, 9.85, z - 1.77),
                    (x - 1.61, 9.07, z + 1.77),
                    (x + 1.61, 9.07, z + 1.77),
                    (x + 1.61, 9.85, z - 1.77),
                ],
                "264068",
                "solar",
            )
    d.origin()


def demonstration(d):
    # An illustrative outdoor PV installation with rack framing and cabling.
    for j in [-1, 0, 1]:
        for i in range(5):
            x = -43 + (i - 2) * 3.45
            z = 41 + j * 4.39
            for side in (-1, 1):
                d.box(x + side * 1.31, 0.12, z - 0.75, 0.1, 1.78, 0.1, "686668")
                d.box(x + side * 1.31, 0.12, z + 0.76, 0.1, 1.12, 0.1, "686668")
                d.beam(
                    (x + side * 1.31, 2.05, z - 1.3),
                    (x + side * 1.31, 0.92, z + 1.3),
                    0.11,
                    0.11,
                    "b3babe",
                )
            d.patch(
                [
                    (x - 1.69, 2.23, z - 1.56),
                    (x - 1.69, 0.87, z + 1.56),
                    (x + 1.69, 0.87, z + 1.56),
                    (x + 1.69, 2.23, z - 1.56),
                ],
                "2f4c6e",
                "solar",
            )
            for edge in (-1, 1):
                d.beam(
                    (x + edge * 1.685, 2.23, z - 1.56),
                    (x + edge * 1.685, 0.87, z + 1.56),
                    0.061,
                    0.12,
                    "c3c1bb",
                )
                d.box(x, 1.52 - edge * 0.68, z + edge * 1.56, 3.4, 0.078, 0.05, "aea89e")
    d.box(-43, 0.03, 41, 19, 0.13, 14, ("baa28d", "gravel"))
    d.box(-32.57, 0, 41, 0.82, 1.78, 0.68, "eeeae4")
    d.box(-32.57, 1.02, 41.36, 0.48, 0.31, 0.032, "284454")


def grounds(d):
    d.site(128, 126, "9fa45d")
    d.pad(0, 29, 11, 58, ("c69476", "paver"), 0.069)
    d.pad(0, 17, 83, 4.35, PAVING, 0.075)
    d.pad(0, -1.3, 83, 4.35, PAVING, 0.079)
    d.pad(0, -28, 111, 5.5, PAVING, 0.051)
    d.pad(0, 31, 117, 4, PAVING, 0.061)
    d.pad(-16, 41, 44, 3.2, PAVING, 0.08)
    for side in [-1, 1]:
        d.pad(side * 32, 7, 5.83, 68, PAVING, 0.063)
        d.pad(side * 27, -36, 4.7, 17, PAVING, 0.074)
        d.pad(side * 11, 9.1, 4, 13, PAVING, 0.066)
        for j in range(5):
            d.strip(side * (4.6 - 0.18 * j), 10.1, side * (4.6 - 0.18 * j), 56.7, 0.09, CHALK, 0.085)
        for x in (9, 19, 27):
            d.palm(side * x, 14.4, 6.91)
        for z in [20.2, 26, 36, 46.67]:
            d.palm(side * 7.6, z, 7.73)
        for z in [12.6, 27.6, 38.3, 49]:
            d.solar_lamp(side * 6, z)
        for z in (7, 21, 35):
            d.solar_lamp(side * 28.4, z)
        for z in (-45, -30, -19, -8, 2, 13, 25, 38, 49):
            d.shade_tree(side * 55.8, z, d.rng.uniform(6.3, 10.6))
        for x in [9, 17, 34, 47]:
            d.shade_tree(side * x, -34, 7.34)
        for z in [-35, -49]:
            d.palm(side * 4.33, z, 7.14)
        for z in (22, 25):
            d.hedge(side * 19, z, 15.4)
        for x in (11, 26):
            d.shade_tree(side * x, 23.55, 6.15)
        for x in (15, 20, 24):
            d.bench(side * x, 25.91)
        d.hedge(side * 16.4, 6, 5.62)
        d.hedge(side * 23.46, 6, 5.62)
        d.pad(side * 19.77, 9.78, 14, 4.83, ("ddb091", "paver"), 0.046)
        d.pool(side * 19.77, 9.78, 12.7, 3.76)
        for x in (12.3, 23.27, 34.78, 48.32):
            d.shade_tree(side * x, 52.31, d.rng.uniform(6.1, 9.8))
        for x in (15, 24):
            d.shade_tree(side * x, 36.78, d.rng.uniform(5.1, 8.7))
        d.pad(side * 19.72, -21.45, 21.25, 5.21, PAVING, 0.067)
        d.hedge(side * 19.7, -18, 17.94)
        d.hedge(side * 19.7, -25, 17.94)
    # A gathering court, parking and an interpretive arrival sign.
    d.pad(0, -21, 15, 10, PAVING, 0.059)
    for z in (-18, -23):
        for x in (-6, 6):
            d.palm(x, z, 6)
            d.bench(x - 1.8 if x > 0 else x + 1.8, z)
    d.pad(39.66, 42.11, 23.5, 14.2, ("818282", "asphalt"), 0.055)
    for j in range(9):
        d.strip(28.6 + j * 2.74, 42, 28.6 + j * 2.74, 48.5, 0.088, CHALK, 0.072)
    for j, color in [(0, "ede4d8"), (1, "547181"), (4, "888f9a"), (6, "946250")]:
        d.car(29.96 + 2.74 * j, 45.69, color, pi, 0.057)
    for x in (-14, 14):
        d.box(x, 0.18, 47.6, 13.6, 2.39, 0.83, STONE)
        d.box(x, 0.05, 47.6, 13.91, 0.45, 0.97, SILL)
        d.box(x, 2.57, 47.6, 13.91, 0.16, 0.97, CHALK)
        d.text("RGIPT" if x < 0 else "BENGALURU", x, 1.07, 48.06, 0.97)
        d.hedge(x, 48.76, 13.48)


def generate():
    d = Campus()
    grounds(d)
    main_building(d)
    laboratories(d)
    demonstration(d)
    hostel(d, 40, 12, -pi / 2, "HOSTEL A")
    hostel(d, -27, -41, 0, "HOSTEL B")
    hostel(d, 27, -41, 0, "GIRLS HOSTEL", 4)
    return d
