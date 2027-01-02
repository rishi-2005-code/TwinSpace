"""Render the original examples into thumbnails and an overlapping practice orbit."""

import argparse
import io
import json
import math
import struct
from pathlib import Path

import cv2
import numpy as np
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene
from PIL import Image

from .catalog import CAMPUSES, SCENES
from .geometry import unit
from .outlooks import outlooks


class Renderer:
    """Reads only the simple uncompressed glTF layout produced by TwinSpace."""

    def __init__(self, path):
        buf = path.read_bytes()
        length = struct.unpack_from("<I", buf, 12)[0]
        doc = json.loads(buf[20 : 20 + length])
        binary = memoryview(buf)[28 + length :]

        def view(i):
            v = doc["bufferViews"][i]
            return binary[v["byteOffset"] : v["byteOffset"] + v["byteLength"]]

        def read(i):
            a = doc["accessors"][i]
            return np.frombuffer(
                view(a["bufferView"]), "<f4" if a["componentType"] == 5126 else "<u4"
            ).reshape(a["count"], -1)

        self.scene = EmbreeScene()
        triangles = []
        self.parts = []
        n = 0
        for part in doc["meshes"][0]["primitives"]:
            a = part["attributes"]
            f = read(part["indices"]).reshape(-1, 3)
            triangles.append(read(a["POSITION"])[f])
            if "COLOR_0" in a:
                color = read(a["COLOR_0"])
                srgb = np.where(color <= 0.0031308, 12.92 * color, 1.055 * color ** (1 / 2.4) - 0.055)
                attrs = srgb[f] * 255
                tex = None
            else:
                attrs = read(a["TEXCOORD_0"])[f]
                tex = np.asarray(Image.open(io.BytesIO(view(doc["images"][0]["bufferView"]))))
            self.parts.append((n, n + len(f), attrs, tex))
            n += len(f)
        self.soup = np.concatenate(triangles)
        self.mesh = TriangleMesh(self.scene, self.soup)

    def render(self, eye, target, width=960, height=720, focal=1.0, ortho=0, ss=2):
        forward = unit(np.array(target) - eye)
        side = unit(np.cross(forward, [0, 1.0, 0]))
        up = unit(np.cross(side, forward))
        eye = np.asarray(eye, dtype="f")
        out = np.zeros((height * ss, width * ss, 3), "u1")
        maxdim = max(width, height) * ss
        for start in range(0, height * ss, 160):
            dest = out[start : start + 160]
            y, x = np.indices(dest.shape[:2], dtype="f")
            x = (x.flatten() + 0.5 - width * ss * 0.5) / maxdim
            y = (height * ss * 0.5 - y.flatten() - 0.5 - start) / maxdim
            diff = (x[:, None] * side + y[:, None] * up).astype("f")
            rays = np.broadcast_to(forward, diff.shape).astype("f").copy()
            origins = np.broadcast_to(eye, diff.shape).copy()
            if ortho:
                origins += ortho * diff
            else:
                rays += diff / focal
            hit = self.scene.run(origins, rays, output=1)
            prim = hit["primID"]
            sky = np.clip(0.65 + 1.1 * rays[:, 1:], 0, 1)
            col = np.array([130, 181, 222], "f") + (1 - sky[:, :1]) * np.array([102, 58, 24], "f")
            for lo, hi, attr, texture in self.parts:
                mask = (prim >= lo) & (prim < hi)
                if not mask.any():
                    continue
                a, b, c = attr[prim[mask] - lo].transpose(1, 0, 2)
                val = a + hit["u"][mask, None] * (b - a) + hit["v"][mask, None] * (c - a)
                if texture is not None:
                    h, w = texture.shape[:2]
                    col[mask] = texture[
                        (val[:, 1] * h).astype(int).clip(0, h - 1),
                        (val[:, 0] * w).astype(int).clip(0, w - 1),
                    ]
                else:
                    col[mask] = val
            if ortho:
                col[prim < 0] = [238, 239, 241]
            else:
                # Neutral ground beyond the edge of the lot.
                ground = (rays[:, 1] < -0.002) & (prim < 0)
                col[ground] = np.array([211, 211, 202], "f") + 5 * np.cos(x[ground, None] * 18)
            dest[:] = col.reshape(dest.shape).clip(0, 255).astype("u1")
        return Image.fromarray(cv2.resize(out, (width, height), interpolation=cv2.INTER_AREA))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("name", choices=SCENES)
    parser.add_argument("--root", type=Path, default=Path("web/public/samples"))
    parser.add_argument("--practice", action="store_true")
    args = parser.parse_args()
    path = args.root / args.name
    r = Renderer(path / "model.glb")
    eyepoint, aim, focal = {
        "rgipt-jais": ([1.13, 0.83, 2.85], [0, -0.31, 0.52], 0.79),
        "eib-bengaluru": ([0.29, 0.18, 2.21], [0, -0.136, 0.22], 0.947),
        "foundry": ([5.6, 0.75, 8.8], [0, -0.99, 0], 1.06),
        "atrium": ([6.0, 0.9, 7.6], [0, 0.1, 0], 0.83),
        "villa": ([6.84, 0.45, 8.7], [0, -0.21, 0], 1.07),
    }[args.name]
    r.render(eyepoint, aim, 560, 460, focal, ss=3).save(path / "cover.webp", quality=91)
    r.render([11.0, 7.2, 16.0], [0, -0.53, 0], 580, 440, ortho=14.7, ss=2).save(
        path / "mini.webp", quality=90
    )
    if args.name in CAMPUSES:
        # Match the app's world X/Z axes exactly, including non-square limits.
        info = json.loads((path / "geometry.json").read_text())
        scale = info["scale"]
        outlooks(r, args.name, path, info)
        width, height = np.ptp(r.soup.reshape(-1, 3), axis=0)[[0, 2]] * scale
        r.render([0, 10, 1e-6], [0, 0, 0], round(width * 5), round(height * 5), ortho=10, ss=2).save(
            path / "plan.webp", quality=92
        )
    if args.practice:
        target = path / "practice"
        target.mkdir(exist_ok=True)
        for i in range(24):
            t = math.tau * i / 24 + 0.08
            eye = (12.3 * math.sin(t), 6.65 + 0.95 * math.cos(3 * t), 12.3 * math.cos(t))
            image = r.render(eye, [0, -0.97, 0], 1120, 840, 1.0)
            exif = Image.Exif()
            exif[34665] = {41989: 36}
            image.save(target / f"{i + 1:02d}.jpg", quality=93, exif=exif)
            print("Rendered", i + 1, flush=True)


if __name__ == "__main__":
    main()
