"""Run with python -m scripts.samples.build foundry [--draft]."""

import argparse
import json
from importlib import import_module
from pathlib import Path

from .lighting import Bake


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("name", choices=["foundry", "villa", "atrium"])
    parser.add_argument("--draft", action="store_true")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    path = args.output or Path("web/public/samples") / args.name
    scene = import_module("." + args.name, __package__).generate()
    info = Bake(scene, args.draft).output(path)
    (path / "geometry.json").write_text(json.dumps(info, indent=2) + "\n")


if __name__ == "__main__":
    main()
