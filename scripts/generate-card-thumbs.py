"""Generate thumbnails for the card gallery.

Run after adding or replacing card images:
    python3 scripts/generate-card-thumbs.py

The cards page requests these WebP thumbnails; original card images are only
loaded when a card detail dialog is opened.
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = ROOT / 'res' / 'Cards'
OUT_DIR = SRC_DIR / '.thumbs'
IMAGE_SUFFIXES = {'.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.bmp'}
THUMB_SIZE = (480, 480)


def main():
    generated = 0
    skipped = []
    for source in sorted(SRC_DIR.rglob('*')):
        if not source.is_file() or source.suffix.lower() not in IMAGE_SUFFIXES:
            continue
        if OUT_DIR in source.parents:
            continue
        target = OUT_DIR / source.relative_to(SRC_DIR).with_suffix('.webp')
        try:
            if target.exists() and target.stat().st_mtime >= source.stat().st_mtime:
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with Image.open(source) as image:
                frame = image.convert('RGB')
                frame.thumbnail(THUMB_SIZE, Image.Resampling.LANCZOS)
                frame.save(target, 'WEBP', quality=72, method=4)
            generated += 1
        except Exception as exc:  # noqa: BLE001
            skipped.append((source.relative_to(SRC_DIR).as_posix(), str(exc)))
    print(f'generated {generated} card thumbnails')
    if skipped:
        print('skipped:')
        for name, reason in skipped:
            print(f'  {name}: {reason}')


if __name__ == '__main__':
    main()
