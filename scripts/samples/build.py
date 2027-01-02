"""Run with python -m scripts.samples.build foundry [--draft]."""

import argparse
import json
from importlib import import_module
from pathlib import Path

from .catalog import CAMPUSES, SCENES
from .lighting import Bake


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("name", choices=SCENES)
    parser.add_argument("--draft", action="store_true")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    path = args.output or Path("web/public/samples") / args.name
    scene = import_module("." + args.name.replace("-", "_"), __package__).generate()
    info = Bake(scene, args.draft).output(path, illustrative=args.name in CAMPUSES)
    (path / "geometry.json").write_text(json.dumps(info, indent=2) + "\n")


if __name__ == "__main__":
    main()
