"""Small deterministic writers for self-contained glTF 2.0 and colored, binary PLY."""

import json
import struct
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np


@dataclass
class Surface:
    vertices: np.ndarray
    faces: np.ndarray
    uv: np.ndarray | None = None  # glTF origin is top left
    texture: np.ndarray | None = None  # RGB uint8
    colors: np.ndarray | None = None  # sRGB uint8
    name: str = "Surface"


def write_glb(path: Path, surfaces: list[Surface], extras: dict | None = None):
    """Use unlit materials so photographic colors survive in other viewers."""
    buf = bytearray()
    views, accessors, materials, images, textures, prims = [], [], [], [], [], []
    doc = {
        "asset": {"version": "2.0", "generator": "TwinSpace"},
        "extensionsUsed": ["KHR_materials_unlit"],
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "TwinSpace", "extras": extras or {}}],
        "meshes": [{"primitives": prims}],
        "bufferViews": views,
        "accessors": accessors,
        "materials": materials,
    }

    def append(payload: bytes, target=0):
        view = {"buffer": 0, "byteOffset": len(buf), "byteLength": len(payload)}
        if target:
            view["target"] = target
        views.append(view)
        buf.extend(payload)
        buf.extend(b"\0" * (-len(buf) % 4))
        return len(views) - 1

    def array(values, kind, is_position=False):
        scalar = kind == "SCALAR"
        values = np.ascontiguousarray(values, dtype="<u4" if scalar else "<f4")
        if not np.isfinite(values).all():
            raise ValueError("Non-finite geometry")
        data = {
            "bufferView": append(values.tobytes(), 34963 if scalar else 34962),
            "componentType": 5125 if scalar else 5126,
            "count": len(values),
            "type": kind,
        }
        if is_position:
            data.update(min=values.min(0).tolist(), max=values.max(0).tolist())
        accessors.append(data)
        return len(accessors) - 1

    for part in surfaces:
        if len(part.faces) == 0:
            continue
        attrs = {"POSITION": array(part.vertices, "VEC3", True)}
        pbr = {"metallicFactor": 0, "roughnessFactor": 1}
        if part.colors is not None:
            c = part.colors.astype("f") / 255
            linear = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
            attrs["COLOR_0"] = array(linear, "VEC3")
        if part.texture is not None and part.uv is not None:
            ok, jpg = cv2.imencode(
                ".jpg", cv2.cvtColor(part.texture, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 94]
            )
            if not ok:
                raise ValueError("Texture encoding failed")
            attrs["TEXCOORD_0"] = array(part.uv, "VEC2")
            images.append({"bufferView": append(jpg.tobytes()), "mimeType": "image/jpeg"})
            textures.append({"sampler": 0, "source": len(images) - 1})
            pbr["baseColorTexture"] = {"index": len(textures) - 1}
        prims.append(
            {
                "attributes": attrs,
                "indices": array(part.faces.reshape(-1), "SCALAR"),
                "material": len(materials),
            }
        )
        materials.append(
            {
                "name": part.name,
                "doubleSided": True,
                "extensions": {"KHR_materials_unlit": {}},
                "pbrMetallicRoughness": pbr,
            }
        )
    if textures:
        doc.update(images=images, textures=textures, samplers=[{"wrapS": 33071, "wrapT": 33071}])
    if not prims:
        raise ValueError("No faces found")
    doc.update(buffers=[{"byteLength": len(buf)}])
    raw = json.dumps(doc, separators=(",", ":"), allow_nan=False).encode()
    raw += b" " * (-len(raw) % 4)
    with path.open("wb") as out:
        out.write(struct.pack("<4sIIII", b"glTF", 2, 28 + len(raw) + len(buf), len(raw), 0x4E4F534A))
        out.write(raw)
        out.write(struct.pack("<II", len(buf), 0x004E4942))
        out.write(buf)


def write_ply(path: Path, xyz: np.ndarray, rgb: np.ndarray):
    points = np.empty(len(xyz), dtype=[("xyz", "<f4", (3,)), ("rgb", "u1", (3,))])
    points["xyz"] = xyz
    points["rgb"] = rgb
    with path.open("wb") as out:
        out.write(
            (
                "ply\nformat binary_little_endian 1.0\n"
                f"element vertex {len(points)}\n"
                "property float x\nproperty float y\nproperty float z\n"
                "property uchar red\nproperty uchar green\nproperty uchar blue\n"
                "end_header\n"
            ).encode("ascii")
        )
        out.write(points.tobytes())
