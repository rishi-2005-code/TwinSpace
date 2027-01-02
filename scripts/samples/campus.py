"""Landscape and facade components for the two illustrative campus tours.

All dimensions are design estimates. The drawings are studies of visible features
in public views, not reconstructions from a measured site plan.
"""

from math import cos, hypot, pi, sin, tau

from .geometry import Drawing, tint

PAVING = ("d8cbb6", "paver")
CURB = ("ddd7c8", "concrete")
SHADE = "54483f"
PANE = ("34566a", "glass")
CHALK = "fff9e9"
# Path coordinates in a 4 x 6 cell. Thin planar strokes stay legible at a
# pedestrian's eye level without depending on a particular installed font.
LETTERS = {
    "A": "0602204246 0343",
    "B": "06003041423303 3344453606",
    "C": "4130100105163645",
    "D": "06002041452606",
    "E": "40000646 0333",
    "F": "400006 0333",
    "G": "41301001051636454323",
    "H": "0006 0343 4046",
    "I": "0040 2026 0646",
    "J": "104045361605",
    "K": "0006 400346",
    "L": "000646",
    "M": "0600234046",
    "N": "06004640",
    "O": "103041453616050110",
    "P": "06003041423303",
    "Q": "103041453616050110 2446",
    "R": "06003041423303 1346",
    "S": "403010010213334445361606",
    "T": "0040 2026",
    "U": "000516364540",
    "V": "002640",
    "W": "0006234640",
    "X": "0046 4006",
    "Y": "002340 2326",
    "Z": "00400646",
    " ": "",
}


class Campus(Drawing):
    def text(self, label, x, y, z, h, color=SHADE):
        for i, char in enumerate(label):
            start = x + (i - (len(label) - 1) * 0.5) * h * 0.876 - 0.286 * h
            for seq in LETTERS[char].split():
                pts = [
                    (start + int(a) * h * 0.143, y + h * (1 - int(b) / 6))
                    for a, b in zip(seq[::2], seq[1::2], strict=True)
                ]
                for (a, b), (c, d) in zip(pts, pts[1:], strict=False):
                    dx, dy = c - a, d - b
                    s = 0.066 * h / hypot(dx, dy)
                    self.patch(
                        [
                            (a - (dx - dy) * s, b - (dy + dx) * s, z),
                            (c + (dx + dy) * s, d + (dy - dx) * s, z),
                            (c + (dx - dy) * s, d + (dy + dx) * s, z),
                            (a - (dx + dy) * s, b - (dy - dx) * s, z),
                        ],
                        color,
                        normal=(0, 0, 1),
                    )

    def pad(self, x, z, w, d, finish=PAVING, y=0.045):
        self.box(x, 0, z, w, y, d, finish, sides="t")

    def site(self, w, d, color="94a962"):
        self.box(0, -0.11, 0, w, 0.11, d, "a49379", "concrete", sides="fbrlu")
        self.pad(0, 0, w, d, (color, "grass"), 0.001)
        # A curb and a continuous loop walking path around the landscaped site.
        for i in [-1, 1]:
            self.pad(i * (w / 2 - 6), 0, 3.4, d - 9, PAVING, 0.022)
            self.pad(0, i * (d / 2 - 6), w - 11, 3.4, PAVING, 0.026)
            self.box(i * (w / 2 - 0.1), 0, 0, 0.2, 0.27, d, CURB)
            self.box(0, 0, i * (d / 2 - 0.1), w - 0.4, 0.27, 0.2, CURB)

    def glass(self, x, y, z, w, h, cols=2, rows=1, frame="e2dfd1", glass=PANE):
        self.box(x, y, z, w, h, 0.08, frame, sides="frlt")
        self.box(x, y + 0.085, z + 0.045, w - 0.16, h - 0.17, 0.015, glass, sides="f")
        for j in range(1, cols):
            self.box(x + w * (j / cols - 0.5), y, z + 0.065, 0.052, h, 0.03, frame, sides="f")
        for j in range(1, rows):
            self.box(x, y + h * j / rows, z + 0.067, w, 0.053, 0.035, frame, sides="f")

    def double_door(self, x, z, y=0.07, w=3.28, frame="4c4842"):
        self.glass(x, y, z, w, 3.15, 4, 1, frame, ("263b46", "glass"))
        for h in (0.18, 2.46):
            self.box(x, y + h, z + 0.09, w, 0.11, 0.075, frame)
        for side in (-1, 1):
            self.box(x + side * 0.13, y + 0.87, z + 0.18, 0.045, 0.58, 0.06, "eddfbf")
            self.box(x + side * w * 0.24, y + 1.47, z + 0.09, w * 0.456, 0.042, 0.03, "c4d8de")
        self.box(x, y - 0.055, z + 0.20, w + 0.1, 0.06, 0.4, CURB)

    def roof(self, x, z, y, w, depth, trim=CHALK):
        self.box(x, y, z, w, 0.13, depth, ("beb5a7", "gravel"), sides="tfrlb")
        for side in (-1, 1):
            self.box(x + side * (w / 2 - 0.09), y, z, 0.18, 0.56, depth, trim, sides="frlbt")
            self.box(x, y, z + side * (depth / 2 - 0.09), w - 0.36, 0.56, 0.18, trim, sides="fbt")

    def palm(self, x, z, h=6):
        r = self.rng
        lean = r.uniform(-0.23, 0.23)
        self.pipe((x, 0, z), (x + lean, h, z), 0.031 * h, "70533a", sides=7, r2=0.019 * h, caps=False)
        for i in range(13):
            angle = 2.4 * i + r.uniform(-0.15, 0.15)
            reach = h * (0.365 - 0.07 * (i // 5)) * r.uniform(0.93, 1.09)
            high = (i // 5) * 0.16 - 0.18 + r.uniform(-0.07, 0.07)

            def section(t, angle=angle, reach=reach, high=high):
                v = h * (1 + 0.17 * sin(pi * t) + high * t)
                return (x + lean + reach * t * sin(angle), v, z + reach * t * cos(angle))

            tone = r.choice(["64843c", "526e35", "658e48", "7c983c", "517b41"])
            for j in range(4):
                a, b = section(j / 4), section((j + 1) / 4)
                for side in (-1, 1):

                    def edge(p, t, side=side, angle=angle):
                        s = 0.042 * h * (0.29 + 0.71 * sin(pi * t)) * (1 - t**9)
                        return (
                            p[0] + side * s * cos(angle),
                            p[1] - 0.6 * s,
                            p[2] - side * s * sin(angle),
                        )

                    points = [a, b, edge(b, (j + 1) / 4), edge(a, j / 4)]
                    if j == 3:
                        points.pop(2)
                    self.patch(points, tint(tone, r.uniform(0.85, 1.16)), "leaf", normal=(0, 1, 0))

    def shade_tree(self, x, z, h=7):
        r = self.rng
        self.pipe((x, 0, z), (x, h * 0.61, z), 0.033 * h, "694d34", sides=6, r2=0.014 * h, caps=False)
        color = r.choice(["799745", "799a5c", "5b864a", "81a25a", "657e34"])
        for i in range(6):
            t = i * 2.4
            a = 0 if i == 5 else h * r.uniform(0.105, 0.21)
            cx, cz = x + a * sin(t), z + a * cos(t)
            cy = h * (0.82 if i == 5 else r.uniform(0.5, 0.72))
            rad = h * r.uniform(0.16, 0.23)
            self.pipe((x, h * 0.34, z), (cx, cy, cz), 0.011 * h, "6f5339", sides=4, r2=0.01, caps=False)
            base = tint(color, r.uniform(0.79, 1.05))
            ring = [
                (
                    cx + rad * sin(t + j * tau / 6),
                    cy + r.uniform(-0.3, 0.3),
                    cz + rad * cos(t + j * tau / 6),
                )
                for j in range(6)
            ]
            for j in range(6):
                self.patch(
                    [ring[j - 1], ring[j], (cx, cy + rad, cz)],
                    tint(base, r.uniform(0.98, 1.18)),
                    "leaf",
                )
                self.patch([ring[j], ring[j - 1], (cx, cy - rad * 0.83, cz)], tint(base, 0.80), "leaf")
            self.crown((cx, cy, cz), (rad * 1.19, rad * 1.1, rad * 1.19), base, 32)

    def hedge(self, x, z, w, depth=0.86):
        self.box(x, 0.045, z, w, 0.22, depth, ("b88a69", "brick"), sides="frlbt")
        self.box(x, 0.255, z, w - 0.12, 0.45, depth - 0.1, "637f36", "grass", sides="frlbt")
        n = round(w * 1.3)
        for i in range(n):
            self.crown(
                (x + w * ((i + 0.5) / n - 0.5), 0.68, z),
                (0.52, 0.24, depth * 0.61),
                self.rng.choice(["799338", "92a842", "89a548"]),
                12,
            )

    def solar_lamp(self, x, z):
        self.tube(x, 0.04, z, 0.19, 0.55, "484b48", sides=6)
        self.tube(x, 0.55, z, 0.077, 4.71, "687175", sides=6, r2=0.05, caps=False)
        self.box(x, 4.66, z + 0.34, 0.15, 0.095, 0.76, "6b6b64")
        self.box(x, 4.65, z + 0.71, 0.35, 0.065, 0.53, "eee7ce")
        self.patch(
            [
                (x - 0.62, 5.38, z - 0.41),
                (x - 0.62, 5.17, z + 0.41),
                (x + 0.62, 5.17, z + 0.41),
                (x + 0.62, 5.38, z - 0.41),
            ],
            "324863",
            "solar",
        )

    def bench(self, x, z):
        for s in (-1, 1):
            self.box(x + s * 0.83, 0.045, z, 0.13, 0.42, 0.56, "82776c")
            self.box(x + s * 0.83, 0.4, z - 0.25, 0.09, 0.55, 0.07, "595656")
        for j in range(3):
            self.box(x, 0.47, z + 0.17 * (j - 1), 2.13, 0.055, 0.15, "ae7047")
        for j in range(2):
            self.box(x, 0.66 + j * 0.156, z - 0.2, 2.13, 0.136, 0.05, "ae7047")

    def pool(self, x, z, w, depth):
        self.box(x, 0.04, z, w, 0.22, depth, ("b47858", "brick"))
        self.box(x, 0.26, z, w + 0.08, 0.09, depth + 0.08, CURB)
        self.pad(x, z, w - 0.62, depth - 0.62, ("589492", "water"), 0.358)
