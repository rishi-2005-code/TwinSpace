"""RGIPT Jais. A compact interpretation of the campus gallery, in design metres.

The gallery informs silhouettes, colours and details. Coordinates and all
connections in this study are illustrative. See docs/CAMPUSES.md.
"""

from math import cos, pi, sin, sqrt, tau

from .campus import CHALK, CURB, PAVING, Campus

STONE = ("f5dbac", "concrete")
PLINTH = ("b1917f", "concrete")
WHITE = ("fff0d8", "concrete")
JADE = ("214f57", "glass")


def oculus(d, x, y, z, r, depth=0.3, window=True):
    """A projecting ring with an optional circular, gridded window."""

    def at(angle, radius=r, offset=0):
        return x + radius * sin(angle), y + radius * cos(angle), z + offset

    for i in range(40):
        a, b = i * tau / 40, (i + 1) * tau / 40
        d.patch([at(a), at(b), at(b, r, depth), at(a, r, depth)], WHITE)
        d.patch(
            [at(a, r, depth), at(b, r, depth), at(b, r * 1.063, depth), at(a, r * 1.063, depth)], CHALK
        )
        d.patch(
            [at(b, r * 1.063), at(a, r * 1.063), at(a, r * 1.063, depth), at(b, r * 1.063, depth)],
            WHITE,
        )
        if window:
            d.patch([(x, y, z), at(b), at(a)], "3f6576", "glass")
    if window:
        for j in range(-3, 4):
            dist = r * j / 4
            length = 2 * sqrt(r * r - dist * dist)
            span = r * (0.115 if j % 2 else 0.014)
            col = CHALK if j % 2 else "293d46"
            d.box(
                x + dist, y - length / 2, z + depth * 0.27, span, length, depth * 0.34, col, sides="flr"
            )
            d.box(
                x, y + dist - span / 2, z + depth * 0.39, length, span, depth * 0.32, col, sides="ftu"
            )


def round_plaza(d):
    # Recessed windows, two opposing openings and an open-air inner drum.
    n = 40
    step = tau / n
    a = step / 2
    for i in range(n):
        t = (i + 0.5) * step
        d.origin(angle=t)
        outside, inside = 23 * cos(a), 12 * cos(a)
        half = 23 * sin(a)
        inner = 12 * sin(a)
        gate = i % 20 in (0, 1, 18, 19)
        for radius, width, facade in [(outside, half, 1), (inside, inner, -1)]:

            def band(lo, hi, material, left=-width, right=width, lip=0, radius=radius, facade=facade):
                z = radius + lip * facade
                d.patch(
                    [(left, lo, z), (right, lo, z), (right, hi, z), (left, hi, z)],
                    material,
                    normal=(0, 0, facade),
                )

            top = 17.8 if facade == 1 else 18.65
            edge = width * 0.365
            if not gate:
                for lo, hi, col in [(0.05, 5.0, PLINTH), (5, 13.84, STONE)]:
                    band(lo, hi, col, right=-edge)
                    band(lo, hi, col, left=edge)
                band(0.05, 0.22, PLINTH, left=-edge, right=edge)
                band(0.22, 13.84, JADE, left=-edge, right=edge, lip=-0.22)
                for sign in [-1, 1]:
                    x = sign * edge
                    d.patch(
                        [
                            (x, 0.22, radius),
                            (x, 0.22, radius - facade * 0.22),
                            (x, 13.84, radius - facade * 0.22),
                            (x, 13.84, radius),
                        ],
                        WHITE,
                        normal=(-sign, 0, 0),
                    )
                for y in (3.62, 7.01, 10.4):
                    band(y, y + 0.086, "32454d", left=-edge, right=edge, lip=-0.18)
                if i % 5 == 2:
                    band(8.03, 9.08, STONE, left=-edge, right=edge)
                band(4.96, 5.04, WHITE, right=-edge, lip=0.01)
                band(4.96, 5.04, WHITE, left=edge, lip=0.01)
            band(13.84, top, STONE)
            band(top - 0.19, top, CHALK, lip=0.024)
            band(17.08, top, WHITE, lip=-0.22)
            d.patch(
                [
                    (-width, top, radius),
                    (width, top, radius),
                    (width, top, radius - 0.24 * facade),
                    (-width, top, radius - 0.24 * facade),
                ],
                WHITE,
                normal=(0, 1, 0),
            )
        for y, material, up in [(17.12, ("cec1ae", "gravel"), 1), (13.84, WHITE, -1)]:
            d.patch(
                [(-half, y, outside), (half, y, outside), (inner, y, inside), (-inner, y, inside)],
                material,
                normal=(0, up, 0),
            )
        if gate and i % 20 in (1, 18):
            side = 1 if i % 20 == 1 else -1
            d.patch(
                [
                    (half * side, 0, outside),
                    (inner * side, 0, inside),
                    (inner * side, 13.84, inside),
                    (half * side, 13.84, outside),
                ],
                STONE,
                normal=(-side, 0, 0),
            )
        if not gate and i % 5 == 3:
            d.box(0, 17.13, 16.4, 1.8, 0.42, 3.3, CURB)
            d.box(0, 17.55, 16.4, 1.68, 0.08, 3.18, ("88a7ad", "glass"))
    d.origin()
    for side in [-1, 1]:
        d.origin()
        for col in [-1, 1]:
            x, z = col * 4.16, side * 21.9
            d.box(x, 0.08, z, 0.78, 13.85, 0.93, WHITE)
            d.box(x, 0.08, z, 0.96, 0.48, 1.1, PLINTH)
            d.box(x, 13.35, z, 0.98, 0.49, 1.12, WHITE)
        d.origin(z=side * 22.22, angle=pi if side == -1 else 0)
        d.text("RG PLAZA", 0, 14.88, 0.92, 1.05)
    d.origin()
    d.pad(0, 0, 13.72, 49, PAVING, 0.084)
    d.pad(0, 0, 22.42, 16, PAVING, 0.089)
    for x in (-8.25, 8.25):
        d.hedge(x, 4.8, 2.93)
        d.hedge(x, -4.8, 2.93)
        d.palm(x, 4.82, 5.23)
        d.palm(x, -4.82, 5.23)
        d.bench(x, -3.89)
    # An interpretive library portal in the atrium, facing the main path.
    d.origin(-11.4, 0, 0, pi / 2)
    d.box(0, 0.1, -0.49, 5.54, 4.5, 1.14, STONE)
    d.double_door(0, 0.11, 0.15, 3.98)
    d.box(0, 3.36, 0.26, 5.86, 0.76, 0.52, "685744")
    d.text("CENTRAL LIBRARY", 0, 3.54, 0.54, 0.356, CHALK)
    d.box(0, 4.12, 0.74, 6.2, 0.21, 2.64, WHITE)
    d.origin()


def academic(d, x):
    front = -31
    y = 22.24
    d.origin(x, 0, front)
    d.box(0, 0.035, -12, 20, 4.43, 24, PLINTH, sides="fbrl")
    d.box(0, 4.465, -12, 20, y - 4.465, 24, STONE, sides="fbrl")
    d.roof(0, -12, y, 20, 24, STONE)
    d.box(3, y + 0.13, -17, 5, 2.12, 6, STONE)
    d.box(3, y + 2.24, -17, 5.21, 0.14, 6.21, CHALK)
    sign = 1 if x > 0 else -1
    for back in [False, True]:
        d.origin(x, 0, front - (24 if back else 0), pi if back else 0)
        direction = -sign if back else sign
        for i in range(6):
            d.glass(-4.81 * direction, 0.4 + i * 3.51, 0.024, 3.18, 3.17, 3, 3, "e4ddd1")
        for row in (0, 1, 5):
            for j in (-1, 0, 1):
                if not back and row == 0 and j == 0:
                    continue
                px = (3.23 + j * 3.85) * direction
                d.glass(px, row * 3.52 + 0.96, 0.024, 1.71, 1.72, 1, 1, CHALK)
        oculus(d, 3.23 * direction, 12.26, 0.056, 5.11)
        if not back:
            d.double_door(3.23 * direction, 0.15, 0.12, 3.5)
            d.box(3.23 * direction, 3.26, 0.8, 5.5, 0.54, 2, WHITE)
            d.text("ACADEMIC BLOCK", 3.23 * direction, 3.364, 1.82, 0.321)
    for side in [-1, 1]:
        d.origin(x + side * 10, 0, front - 12, side * pi / 2)
        for j in range(-3, 4):
            for row in range(6):
                if abs(j) == 1 and 1 <= row <= 4:
                    continue
                d.glass(j * 3.18, row * 3.52 + 0.91, 0.025, 1.62, 1.91, 1, 1, CHALK)
        for j in (-1, 1):
            d.box(j * 3.18, 4.27, 0.055, 2.39, 14.1, 0.12, ("4f6370", "glass"))
            d.box(j * 3.18, 4.27, 0.17, 0.24, 14.1, 0.13, WHITE)
    d.origin()


def auditorium(d):
    d.origin(-51, 0, 11)
    d.box(0, 0, -13, 29, 4.7, 21, PLINTH, sides="flrb")
    d.box(0, 4.7, -13, 29, 8.53, 21, STONE, sides="flrb")
    d.roof(0, -13, 13.23, 29, 21, STONE)
    d.box(0, 0, -1.56, 7.8, 5.81, 2.54, ("705645", "wood"))
    d.double_door(0, -0.21, 0.11, 5.1)
    for s in [-1, 1]:
        for j in range(4):
            x = s * (4.6 + j * 3.06)
            d.box(x, 0.05, -1.36, 1.74, 4.66, 2.8, PLINTH)
            d.box(x, 4.71, -1.36, 1.74, 2.21, 2.8, STONE)
        for j in range(5):
            d.glass(s * (5.8 + j * 1.78), 0.44, -2.445, 1.42, 4.69, 1, 2, "745f52")
    d.box(0, 6.91, -1.24, 29, 4.51, 2.7, STONE)
    d.text("VIVEKANAND AUDITORIUM", 0, 7.58, 0.13, 0.49)
    # Open clerestory across the front, with sky visible between the piers.
    for j in range(12):
        d.box((j - 5.5) * 2.47, 11.42, -0.33, 1.23, 3.26, 0.86, STONE)
    d.box(0, 14.68, -0.33, 29, 1.9, 0.86, STONE)
    for s in (-1, 1):
        d.box(s * 14.26, 0, -12, 0.52, 15.64, 24, STONE)
        for j in range(9):
            d.box(s * 14.91, 0, 2.3 - j * 0.32, 1.23, (j + 1) * 0.161, 0.33, CURB)
    d.origin()
    d.pad(-51, 12, 34, 6, ("cdab8d", "paver"), 0.108)


def residence(d):
    d.origin(55, 0, -32)
    d.box(0, 0, -6, 42, 18.55, 12, STONE, sides="frlb")
    d.roof(0, -6, 18.55, 42, 12, STONE)
    for i in range(-6, 7):
        x = i * 3.12
        for row in range(5):
            if abs(i) <= 1 and row in (1, 2, 3):
                continue
            if row or i:
                d.glass(x, 0.9 + row * 3.41, 0.04, 1.52, 1.79, 1, 1, "e4d8c2")
    oculus(d, 0, 9.38, 0.1, 4.25)
    d.double_door(0, 0.12, 0.14)
    d.box(0, 3.26, 1.3, 6, 0.56, 3.27, WHITE)
    d.text("HOSTEL", 0, 3.35, 2.96, 0.38)
    for s in (-1, 1):
        x = 55 + s * 16.6
        d.origin(x, 0, -16)
        d.box(0, 0, 0, 8.8, 17.74, 32, STONE, sides="frlb")
        d.roof(0, 0, 17.74, 8.8, 32, STONE)
        d.box(s * 2, 17.86, 11, 4, 2.44, 6, STONE)
        for row in range(5):
            for j in [-1, 0, 1]:
                d.glass(j * 2.44, row * 3.42 + 0.81, 16.03, 1.45, 1.65, 1, 1)
        for side in (-1, 1):
            d.origin(x + side * 4.4, 0, -16, side * pi / 2)
            for col in range(-4, 5):
                for j in range(5):
                    px = col * 3.44
                    py = 0.93 + j * 3.4
                    d.glass(px, py, 0.07, 1.58, 1.65, 1, 1, "c9b099")
            for col in [-2, 2]:
                d.box(col * 3.44, 4, 0.65, 5.86, 6.39, 1.42, STONE)
                for j in range(2):
                    d.glass(col * 3.44, 4.52 + j * 3.1, 1.39, 4.33, 2.2, 4, 1, "a68670")
    d.origin()
    for s in [-1, 1]:
        d.hedge(55 + s * 6, -26.5, 6.6)
        for z in (-25, -16, -7):
            d.palm(55 + s * 6, z)
    d.pad(55, -13, 4, 40, y=0.123)
    d.pad(55, -3, 28, 3, y=0.118)


def gate(d):
    for side in (-1, 1):
        x = 10.45 * side
        w = 7.4 if side == -1 else 5.6
        y = 7.42 if side == -1 else 6.28
        r = 2.45 if side == -1 else 1.74
        d.origin(x, 0, 48)
        h = y + w / 2
        # Build the full cut-through in the masonry, not a dark disk on a wall.
        for i in range(40):
            a, b = i * tau / 40, (i + 1) * tau / 40

            def ext(t, z, outside=False, y=y, w=w, r=r):
                span = w * 0.5 / max(abs(sin(t)), abs(cos(t))) if outside else r
                return span * sin(t), y + span * cos(t), z

            for face in [-1, 1]:
                z = face * 1.25
                d.patch(
                    [ext(a, z), ext(b, z), ext(b, z, True), ext(a, z, True)], STONE, normal=(0, 0, face)
                )
            d.patch([ext(a, -1.25), ext(b, -1.25), ext(b, 1.25), ext(a, 1.25)], WHITE)
        d.box(0, 0, 0, w, y - w / 2, 2.5, STONE, sides="fbrl")
        for edge in (-1, 1):
            d.box(edge * (w / 2 + 0.12), 0, 0, 0.24, h, 2.5, STONE)
        d.box(0, h, 0, w + 0.48, 0.31, 2.5, WHITE)
        if side == 1:
            d.glass(0, 0.98, 1.29, 2.4, 1.81, 3, 1, "514437")
        else:
            d.text("RGIPT", 0, 1.39, 1.29, 1.07)
        d.origin()
        d.box(side * 28, 0.01, 48, 27.4, 3.78, 0.78, STONE)
        d.box(side * 28, 3.79, 48, 27.55, 0.18, 0.91, WHITE)
        d.text(
            "RAJIV GANDHI INSTITUTE OF PETROLEUM TECHNOLOGY" if side == -1 else "JAIS   UTTAR PRADESH",
            side * 28,
            1.72,
            48.42,
            0.56,
        )
        d.box(side * 5.31, 0.05, 48, 2.2, 2.41, 0.14, "637078", "panel")
        for z in [46.3, 49.7]:
            d.tube(side * 5.46, 0.05, z, 0.101, 5.37, "9c9d94", sides=6)
            for sign in [-1, 1]:
                d.beam(
                    (side * 5.46, 3.65, z), (side * 5.46, 5.23, z + sign * 1.16), 0.076, 0.084, CHALK
                )
    # The open entrance stays clear for the visitor and the follow camera.
    for j in range(10):

        def point(x, i):
            return x, 4.86 + 1.04 * sin(i * pi / 10), 44.6 + i * 0.68

        d.patch([point(-6.8, j), point(-6.8, j + 1), point(7.62, j + 1), point(7.62, j)], CHALK)
        for x in [-6.7, -3.37, 0, 3.37, 7.49]:
            d.beam(point(x, j), point(x, j + 1), 0.085, 0.086, "d9d9d4")


def basketball(d):
    d.origin(55, 0, 17)
    d.pad(0, 0, 32, 18, ("be836e", "concrete"), 0.052)
    d.pad(0, 0, 28, 15, ("466992", "concrete"), 0.065)
    d.strip(0, -7.5, 0, 7.5, 0.113, CHALK, 0.086)
    for i in (-1, 0, 1):
        x = i * 8.17
        for j in range(32):
            a, b = j * tau / 32, (j + 1) * tau / 32
            d.strip(x + 1.8 * cos(a), 1.8 * sin(a), x + 1.8 * cos(b), 1.8 * sin(b), 0.11, CHALK, 0.087)
            d.patch(
                [
                    (x, 0.072, 0),
                    (x + 1.8 * cos(b), 0.072, 1.8 * sin(b)),
                    (x + 1.8 * cos(a), 0.072, 1.8 * sin(a)),
                ],
                "457f77",
            )
    for s in (-1, 1):
        d.strip(-14, s * 7.49, 14, s * 7.49, 0.1, CHALK, 0.084)
        d.strip(14 * s, -7.5, 14 * s, 7.5, 0.1, CHALK, 0.083)
        d.pad(11.085 * s, 0, 5.83, 3.6, "467c78", 0.075)
        for edge in (-1, 1):
            d.strip(14 * s, edge * 1.8, 8.17 * s, edge * 1.8, 0.1, CHALK, 0.083)
        d.strip(8.17 * s, -1.8, 8.17 * s, 1.8, 0.11, CHALK, 0.083)
        d.box(14.75 * s, 0.06, 0, 0.16, 3.56, 0.16, CHALK)
        d.box(13.74 * s, 3.48, 0, 2.1, 0.14, 0.15, CHALK)
        d.box(12.74 * s, 2.94, 0, 0.13, 1.16, 1.86, "f8f6ee")
        for j in range(12):
            a, b = j * tau / 12, (j + 1) * tau / 12
            x = 12.39 * s
            d.beam(
                (x + 0.267 * sin(a), 3.12, 0.267 * cos(a)),
                (x + 0.267 * sin(b), 3.12, 0.267 * cos(b)),
                0.033,
                0.05,
                "ed6931",
            )
    d.origin()


def landscape(d):
    d.site(172, 132)
    d.pad(0, 52, 27, 14, y=0.04)
    d.pad(0, 32, 9.86, 24, y=0.05)
    d.pad(0, 25, 145, 4.1, y=0.062)
    d.pad(-51, 36, 6.8, 47, y=0.06)
    d.pad(0, -27, 146, 8.6, y=0.052)
    d.pad(0, -46, 4.5, 32, y=0.038)
    for s in [-1, 1]:
        d.pad(s * 28, 0, 4.7, 50, y=0.052)
        d.strip(s * 6, 26, s * 28, 12, 4.33, PAVING, 0.078)
        d.pad(s * 23.2, -31, 5.33, 2.26, y=0.125)
        d.pool(s * 23, 34, 20, 6.2)
        d.hedge(s * 23, 29, 19)
        d.hedge(s * 23, 39.35, 19)
        for x in (10, 36):
            for z in (29, 39):
                d.palm(x * s, z, 6.42)
        for z in (29, 41, 54):
            d.solar_lamp(6.4 * s, z)
        for x in (16.5, 23, 29.5):
            d.bench(x * s, 40.4)
        for x in (9, 17, 25, 33):
            d.palm(s * x, 52.5, 5.95)
        for x in (35, 64):
            d.solar_lamp(x * s, 22)
        for z in (-23, -11, 0, 11):
            d.solar_lamp(31 * s, z)
        for z in range(-53, 59, 10):
            d.shade_tree(s * 76, z, d.rng.uniform(6, 10))
        for x in [6, 17, 28, 39, 50, 61, 71]:
            d.shade_tree(s * x, -58, d.rng.uniform(5, 8))
        for x in [44, 58, 68]:
            for z in [34, 46, 56]:
                d.shade_tree(s * x, z, d.rng.uniform(6, 10))
    for x in (-66, -59, -43, -36):
        for z in (-20, 18):
            d.palm(x, z, 6.78)
    for z in (-53, -41, -32):
        for x in (-64, -43):
            d.shade_tree(x, z, 7.4)
    d.pad(-51, -42, 28, 20, ("888583", "asphalt"), 0.05)
    for j in range(9):
        x = -62.0 + j * 2.77
        for s in [-1, 1]:
            d.strip(x, -42 + 4 * s, x, -42 + 9 * s, 0.087, CHALK, 0.07)
    for j, col in [(0, "eeeae3"), (2, "414c64"), (5, "b27861"), (6, "d1d1c5")]:
        d.car(-60.6 + 2.77 * j, -48.4, col, y=0.05)
    for j in range(3):
        d.strip((j - 1) * 1.4, 24.5, (j - 1) * 1.4, 47, 0.11, ("b27058", "brick"), 0.09)


def generate():
    d = Campus()
    landscape(d)
    round_plaza(d)
    academic(d, -20)
    academic(d, 20)
    auditorium(d)
    residence(d)
    gate(d)
    basketball(d)
    return d
