import random
from pathlib import Path
from typing import Tuple

from django.conf import settings
from django.core.management.base import BaseCommand
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from orders.services.sample_orders_service import SAMPLE_ORDER_CATALOG

FONT_CANDIDATES = [
    r"C:\Windows\Fonts\Inkfree.ttf",
    r"C:\Windows\Fonts\segoepr.ttf",
    r"C:\Windows\Fonts\segoesc.ttf",
    r"C:\Windows\Fonts\segoeprb.ttf",
    r"C:\Windows\Fonts\mvboli.ttf",
    r"C:\Windows\Fonts\segoescb.ttf",
    r"C:\Windows\Fonts\comic.ttf",
    r"C:\Windows\Fonts\Gabriola.ttf",
]


def _load_font(index: int, size: int):
    for offset in range(len(FONT_CANDIDATES)):
        candidate = Path(FONT_CANDIDATES[(index + offset) % len(FONT_CANDIDATES)])
        if candidate.exists():
            try:
                return ImageFont.truetype(str(candidate), size)
            except OSError:
                continue
    return ImageFont.load_default()


def _create_paper_background(width: int, height: int, style: str, rng: random.Random) -> Image.Image:
    if style == "cream_pad":
        base_color = (252, 248, 232)
    elif style == "kraft":
        base_color = (224, 204, 174)
    elif style == "plain_offwhite":
        base_color = (247, 248, 246)
    else:
        base_color = (253, 253, 251)

    img = Image.new("RGB", (width, height), base_color)
    draw = ImageDraw.Draw(img)

    for _ in range(1800):
        x = rng.randint(0, width - 1)
        y = rng.randint(0, height - 1)
        delta = rng.randint(-9, 6)
        c = tuple(max(0, min(255, ch + delta)) for ch in base_color)
        draw.point((x, y), fill=c)

    if style in ("ruled_white", "cream_pad"):
        line_color = (196, 214, 235) if style == "ruled_white" else (218, 210, 185)
        for y in range(150, height - 40, 74):
            draw.line([(40, y), (width - 40, y)], fill=line_color, width=2)
        if style == "ruled_white":
            draw.line([(108, 25), (108, height - 25)], fill=(235, 165, 165), width=2)
    elif style == "grid_pad":
        grid_color = (214, 226, 230)
        for x in range(40, width - 30, 48):
            draw.line([(x, 30), (x, height - 30)], fill=grid_color, width=1)
        for y in range(40, height - 30, 48):
            draw.line([(30, y), (width - 30, y)], fill=grid_color, width=1)

    return img


def _draw_handwritten_line(draw, text, x, y, font, ink: Tuple[int, int, int], messy: bool, rng: random.Random) -> None:
    cursor_x = x
    for word in text.split(" "):
        word_y = y + (rng.randint(-4, 4) if messy else rng.randint(-1, 2))
        jitter_ink = tuple(max(0, min(255, ch + rng.randint(-12, 12))) for ch in ink)
        draw.text((cursor_x, word_y), word, font=font, fill=jitter_ink)
        bbox = draw.textbbox((cursor_x, word_y), word + " ", font=font)
        cursor_x = bbox[2] + (rng.randint(2, 10) if messy else 2)


def generate_all_samples() -> list[Path]:
    out_dir = settings.SAMPLE_ORDERS_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    generated: list[Path] = []
    width, height = 1040, 760

    for idx, sample in enumerate(SAMPLE_ORDER_CATALOG):
        rng = random.Random(1000 + idx)
        img = _create_paper_background(width, height, sample.get("paper", "ruled_white"), rng)
        draw = ImageDraw.Draw(img)

        header_font = _load_font(idx, 34)
        body_font = _load_font(idx, 40 if not sample.get("messy") else 38)
        ink: Tuple[int, int, int] = sample.get("ink", (22, 45, 110))

        draw.text((125, 62), f"Order Slip #{idx + 1}", font=header_font, fill=ink)
        draw.line([(125, 108), (430, 111)], fill=ink, width=2)

        smudge_lines = set(sample.get("smudge_lines", []))
        for line_idx, line_text in enumerate(sample["lines"]):
            y = 165 + line_idx * 94
            _draw_handwritten_line(
                draw=draw,
                text=line_text,
                x=128 + rng.randint(-6, 8),
                y=y,
                font=body_font,
                ink=ink,
                messy=bool(sample.get("messy")),
                rng=rng,
            )
            if line_idx in smudge_lines:
                for _ in range(6):
                    sy = y + 18 + rng.randint(-8, 12)
                    draw.line([(132, sy), (520 + rng.randint(-40, 40), sy + rng.randint(-6, 6))], fill=(55, 65, 81), width=4)

        tilt = float(sample.get("tilt", 0.0))
        if abs(tilt) > 0.1:
            img = img.rotate(tilt, expand=False, fillcolor=(245, 245, 243), resample=Image.BICUBIC)

        img = img.filter(ImageFilter.SMOOTH_MORE).filter(ImageFilter.SHARPEN)
        out_path = out_dir / sample["filename"]
        img.save(out_path, format="PNG", optimize=True)
        generated.append(out_path)

    return generated


class Command(BaseCommand):
    help = "Generate 8 realistic handwritten sample order PNG images."

    def handle(self, *args, **options):
        paths = generate_all_samples()
        self.stdout.write(self.style.SUCCESS(f"Generated {len(paths)} sample order images in {settings.SAMPLE_ORDERS_DIR}"))
