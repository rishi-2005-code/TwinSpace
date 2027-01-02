"""Refresh the viewer metadata after changing an authored sample."""

import json
from pathlib import Path

import trimesh

from .catalog import SCENES


def main():
    root = Path("web/public/samples")
    index = {}
    for name in SCENES:
        folder = root / name
        stats = json.loads((folder / "geometry.json").read_text())
        path = folder / "model.glb"
        model = trimesh.load_scene(path)
        if sum(len(m.faces) for m in model.geometry.values()) != stats["faces"]:
            raise ValueError(f"Outdated statistics for {name}")
        index[name] = {**stats, "bounds": model.bounds.tolist(), "size": path.stat().st_size}
    Path("web/src/samples.json").write_text(json.dumps(index, indent=2) + "\n")


if __name__ == "__main__":
    main()
