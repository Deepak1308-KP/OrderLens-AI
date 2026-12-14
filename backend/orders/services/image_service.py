import io
import uuid
from pathlib import Path
from typing import Optional

import cv2
import numpy as np
from django.conf import settings
from PIL import Image, ImageOps, UnidentifiedImageError


class ImageValidationError(Exception):
    pass


def validate_and_load_image(file_bytes: bytes, filename: str) -> tuple[Image.Image, str]:
    if not file_bytes:
        raise ImageValidationError("Uploaded file is empty.")
    if len(file_bytes) > settings.MAX_UPLOAD_BYTES:
        raise ImageValidationError(
            f"Image exceeds maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB} MB."
        )

    ext = Path(filename or "").suffix.lower().lstrip(".")
    if ext not in settings.ALLOWED_IMAGE_EXTENSIONS:
        raise ImageValidationError(
            f"Unsupported file extension '.{ext}'. Allowed: {', '.join(sorted(settings.ALLOWED_IMAGE_EXTENSIONS))}."
        )

    try:
        img = Image.open(io.BytesIO(file_bytes))
        img.verify()
        img = Image.open(io.BytesIO(file_bytes))
        img = ImageOps.exif_transpose(img)
        if img.mode not in ("RGB", "L"):
            img = img.convert("RGB")
        elif img.mode == "L":
            img = img.convert("RGB")
    except (UnidentifiedImageError, OSError) as exc:
        raise ImageValidationError("Invalid or corrupted image file.") from exc

    return img, ext


def transform_and_enhance_image(
    img: Image.Image,
    rotation_degrees: int = 0,
    crop_box: Optional[tuple[float, float, float, float]] = None,
    enhance_readability: bool = True,
) -> tuple[Image.Image, Image.Image]:
    working = img.copy()

    if rotation_degrees % 360 != 0:
        working = working.rotate(-(rotation_degrees % 360), expand=True, fillcolor=(255, 255, 255))

    if crop_box is not None:
        rx, ry, rw, rh = crop_box
        w, h = working.size
        left = max(0, min(w - 1, int(rx * w)))
        top = max(0, min(h - 1, int(ry * h)))
        right = max(left + 10, min(w, int((rx + rw) * w)))
        bottom = max(top + 10, min(h, int((ry + rh) * h)))
        working = working.crop((left, top, right, bottom))

    display_image = working.copy()
    if not enhance_readability:
        return display_image, working

    rgb_np = np.array(working)
    bgr = cv2.cvtColor(rgb_np, cv2.COLOR_RGB2BGR)

    h, w = bgr.shape[:2]
    max_dim = max(h, w)
    if max_dim < 1200:
        scale = min(2.0, 1200.0 / max(1, max_dim))
        bgr = cv2.resize(bgr, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_CUBIC)
    elif max_dim > 2400:
        scale = 2400.0 / max_dim
        bgr = cv2.resize(bgr, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)

    denoised = cv2.fastNlMeansDenoisingColored(bgr, None, 5, 5, 7, 15)
    lab = cv2.cvtColor(denoised, cv2.COLOR_BGR2LAB)
    l_chan, a_chan, b_chan = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
    l_enhanced = clahe.apply(l_chan)
    merged = cv2.merge((l_enhanced, a_chan, b_chan))
    enhanced_bgr = cv2.cvtColor(merged, cv2.COLOR_LAB2BGR)

    blurred = cv2.GaussianBlur(enhanced_bgr, (0, 0), 1.2)
    sharpened = cv2.addWeighted(enhanced_bgr, 1.35, blurred, -0.35, 0)
    enhanced_rgb = cv2.cvtColor(sharpened, cv2.COLOR_BGR2RGB)
    return display_image, Image.fromarray(enhanced_rgb)


def save_uploaded_images(
    display_img: Image.Image,
    enhanced_img: Image.Image,
    original_ext: str,
) -> dict:
    upload_dir = settings.UPLOAD_DIR
    upload_dir.mkdir(parents=True, exist_ok=True)
    token = uuid.uuid4().hex
    ext = "png" if original_ext not in ("jpg", "jpeg", "png", "webp") else original_ext

    stored_filename = f"order_{token}.{ext}"
    processed_filename = f"order_{token}_enhanced.png"

    stored_path = upload_dir / stored_filename
    processed_path = upload_dir / processed_filename

    save_format = "JPEG" if ext in ("jpg", "jpeg") else ext.upper()
    if save_format == "JPEG":
        display_img.save(stored_path, format="JPEG", quality=92, optimize=True)
    else:
        display_img.save(stored_path, format=save_format)

    enhanced_img.save(processed_path, format="PNG", optimize=True)

    return {
        "stored_filename": stored_filename,
        "processed_filename": processed_filename,
        "storage_path": str(stored_path),
        "processed_path": str(processed_path),
        "file_size_bytes": stored_path.stat().st_size,
        "width": display_img.width,
        "height": display_img.height,
    }
