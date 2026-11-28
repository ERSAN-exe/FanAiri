"""Generate one WebP thumbnail for a site image.

Usage:
    python3 scripts/generate-thumb.py <source> <target> [maxEdge] [quality]

Used by the Node server when a large upload or asset needs a list thumbnail.
Requires Pillow (`python3 -m pip install Pillow`).
"""
import sys
from pathlib import Path

from PIL import Image, ImageOps


def main():
    if len(sys.argv) < 3:
        raise SystemExit('usage: generate-thumb.py <source> <target> [maxEdge] [quality]')
    source = Path(sys.argv[1])
    target = Path(sys.argv[2])
    max_edge = int(sys.argv[3]) if len(sys.argv) > 3 else 720
    quality = int(sys.argv[4]) if len(sys.argv) > 4 else 74
    target.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(source) as image:
        if getattr(image, 'is_animated', False):
            image.seek(0)
        frame = ImageOps.exif_transpose(image)
        if 'A' in frame.getbands():
            frame = frame.convert('RGBA')
        else:
            frame = frame.convert('RGB')
        frame.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)
        frame.save(target, 'WEBP', quality=quality, method=4)


if __name__ == '__main__':
    main()
