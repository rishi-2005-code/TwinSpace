"""Validate & normalize still photos. Only sanitized pixels and optical hints survive."""

import hashlib
import io
import math
import warnings
from pathlib import Path

import pillow_heif
from PIL import Image, ImageOps, UnidentifiedImageError

from .config import MAX_FILE, MAX_PIXELS

pillow_heif.register_heif_opener()
Image.MAX_IMAGE_PIXELS = MAX_PIXELS


class PhotoError(ValueError):
    pass


def _lens_hint(img: Image.Image) -> float | None:
    try:
        focal_35mm = float(img.getexif().get_ifd(34665).get(41989, 0))
        if 10 <= focal_35mm <= 350 and math.isfinite(focal_35mm):
            return round(focal_35mm / 36, 5)
    except (ValueError, AttributeError, KeyError, IndexError, TypeError, OSError, OverflowError):
        pass
    return None


def normalize(data: bytes, root: Path, index: int) -> dict:
    """Return metadata for a fresh RGB JPEG. Never use client names on disk."""
    if len(data) > MAX_FILE:
        raise PhotoError("Each photo must be 32 MB or smaller.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(
                io.BytesIO(data), formats=("JPEG", "PNG", "WEBP", "HEIF", "AVIF", "TIFF")
            ) as img:
                if getattr(img, "is_animated", False):
                    raise PhotoError("Use still photos instead of an animation.")
                if img.width * img.height > MAX_PIXELS:
                    raise PhotoError("This photo exceeds 65 megapixels.")
                if min(img.size) < 128 or max(img.size) > 5 * min(img.size):
                    raise PhotoError(
                        "Use photos at least 128 pixels on each side with an aspect ratio up to 5:1."
                    )
                focal = _lens_hint(img)
                img.draft("RGB", (2000, 2000))
                img.thumbnail((2048, 2048), Image.Resampling.LANCZOS)
                photo = ImageOps.exif_transpose(img).convert("RGB")
                # Start a new image to drop EXIF, comments, ICC and embedded thumbnails.
                out = Image.frombytes("RGB", photo.size, photo.tobytes())
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise PhotoError("This photo exceeds 65 megapixels.") from exc
    except PhotoError:
        raise
    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        TypeError,
        SyntaxError,
        RuntimeError,
        EOFError,
    ) as exc:
        raise PhotoError(
            "Could not decode a photo. Use a valid JPG, PNG, HEIC, AVIF, WebP or TIFF file."
        ) from exc
    filename = f"{index:03d}.jpg"
    info = {
        "width": out.width,
        "height": out.height,
        "focal": focal,
        "id": index,
        "fingerprint": hashlib.sha256(out.tobytes()).hexdigest(),
    }
    out.save(root / "images" / filename, quality=94, optimize=True)
    out.thumbnail((384, 384), Image.Resampling.LANCZOS)
    out.save(root / "thumbs" / filename, quality=86)
    return info
