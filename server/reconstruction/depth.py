"""Depth Anything V2 Small. Only the public weights are downloaded, never images."""

import hashlib
import os
import tempfile
import urllib.request
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

from server.config import MODEL_DIR, THREADS

ort.disable_telemetry_events()

MODEL = MODEL_DIR / "depth-anything-v2-small.onnx"
REVISION = "4472b7362082ad9968fee890ca0f1e5aca36b93d"
URL = (
    f"https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/{REVISION}/onnx/model.onnx"
)
DIGEST = "afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c"
SIZE = 99_060_839


class ModelUnavailable(Exception):
    pass


def verify(path: Path) -> bool:
    if not path.is_file() or path.stat().st_size != SIZE:
        return False
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest() == DIGEST


def ensure_model() -> Path:
    """Install one pinned model atomically, or use a verified local copy."""
    if verify(MODEL):
        return MODEL
    if os.getenv("TWINSPACE_OFFLINE") == "1":
        raise ModelUnavailable(
            "The depth model is missing or damaged. Run python -m server.reconstruction.depth online first."
        )
    MODEL.parent.mkdir(exist_ok=True, parents=True)
    path = None
    try:
        with tempfile.NamedTemporaryFile(dir=MODEL.parent, delete=False) as out:
            path = Path(out.name)
            with urllib.request.urlopen(URL, timeout=100) as stream:
                while chunk := stream.read(1024 * 1024):
                    if out.write(chunk) and out.tell() > SIZE:
                        raise ValueError("Model exceeds expected size")
        if not verify(path):
            raise ValueError("Model checksum mismatch")
        path.replace(MODEL)
    except (OSError, ValueError, TimeoutError) as exc:
        raise ModelUnavailable(
            "Could not install the depth model. Check the server's connection to Hugging Face and retry."
        ) from exc
    finally:
        if path:
            path.unlink(missing_ok=True)
    return MODEL


class Depth:
    def __init__(self):
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = THREADS
        opts.inter_op_num_threads = 1
        opts.log_severity_level = 3
        self.session = ort.InferenceSession(
            str(ensure_model()), opts, providers=["CPUExecutionProvider"]
        )

    def __call__(self, rgb: np.ndarray, edge: int = 616) -> np.ndarray:
        """Output relative inverse depth at input resolution."""
        h, w = rgb.shape[:2]
        factor = min(edge / max(h, w), 518 / min(h, w))
        width, height = (max(56, 14 * round(d * factor / 14)) for d in (w, h))
        image = cv2.resize(rgb, (width, height), interpolation=cv2.INTER_CUBIC).astype(np.float32)
        image *= 1 / 255.0
        image -= (0.485, 0.456, 0.406)
        image /= (0.229, 0.224, 0.225)
        outputs = self.session.run(
            None, {"pixel_values": np.ascontiguousarray(image.transpose(2, 0, 1)[None])}
        )
        pred = outputs[0][0]
        return cv2.resize(pred, (w, h), interpolation=cv2.INTER_CUBIC)


if __name__ == "__main__":
    print(f"Verified {ensure_model()}")
