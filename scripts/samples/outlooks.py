"""Illustrative window views from the two authored campus meshes."""

import numpy as np

# A virtual viewpoint just outside each corresponding facade, looking out.
# These are intentionally independent of the interior gallery's floor plan.
WINDOWS = {
    "rgipt-jais": {
        "library": ((-10.4, 5.72, 1.8), (6, 4, -2)),
        "computing": ((24, 7, -29), (4, 5, 9)),
        "hostel": ((55, 7.22, -30), (55, 4, 4)),
    },
    "eib-bengaluru": {
        "library": ((-15, 6, 0.98), (4, 4, 33)),
        "it": ((15, 6, 0.98), (-9, 4, 29)),
        "renewables": ((-37.27, 6.7, 17.3), (-1, 6, 3.4)),
        "ev": ((-37.27, 6.21, -1), (0, 6, 10)),
        "hostel-a": ((36.12, 7, 12), (1, 5.75, 8)),
        "hostel-b": ((-27, 7.3, -37), (0, 5.74, -9)),
        "residence": ((27, 7.3, -37), (0, 5.74, -9)),
    },
}


def outlooks(renderer, site, path, info):
    def point(coordinates):
        return (np.array(coordinates) - info["offset"]) / info["scale"]

    for name, (eye, aim) in WINDOWS[site].items():
        view = renderer.render(point(eye), point(aim), 1080, 456, 0.71, ss=2)
        view.save(path / f"window-{name}.webp", quality=86)
