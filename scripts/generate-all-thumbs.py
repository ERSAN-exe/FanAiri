"""Generate list thumbnails for cards, events, illustrations and post images.

Run before deploying or after adding a batch of images:
    python3 scripts/generate-all-thumbs.py

The server also creates missing thumbnails lazily, but pre-generating avoids
first-request delays. Requires Pillow (`python3 -m pip install Pillow`).
"""
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
IMAGE_SUFFIXES = {'.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.bmp'}
ROOTS = [
    (ROOT / 'res' / 'Cards', ROOT / 'res' / 'Cards' / '.thumbs', 480, 72),
    (ROOT / 'res' / 'events', ROOT / 'res' / 'events' / '.thumbs', 720, 74),
    (ROOT / 'UsrContent' / 'illustrates', ROOT / 'UsrContent' / 'illustrates' / '.thumbs', 720, 74),
    (ROOT / 'UsrContent' / 'post-images', ROOT / 'UsrContent' / 'post-images' / '.thumbs', 720, 74),
]


def main():
    generated = 0
    skipped = []
    for source_root, target_root, max_edge, quality in ROOTS:
        if not source_root.exists():
            continue
        for source in sorted(source_root.rglob('*')):
            if (
                not source.is_file()
                or source.suffix.lower() not in IMAGE_SUFFIXES
                or target_root in source.parents
            ):
                continue
            target = target_root / source.relative_to(source_root).with_suffix('.webp')
            try:
                if target.exists() and target.stat().st_mtime >= source.stat().st_mtime:
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                with Image.open(source) as image:
                    if getattr(image, 'is_animated', False):
                        image.seek(0)
                    frame = ImageOps.exif_transpose(image)
                    frame = frame.convert('RGBA') if 'A' in frame.getbands() else frame.convert('RGB')
                    frame.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)
                    frame.save(target, 'WEBP', quality=quality, method=4)
                generated += 1
            except Exception as exc:  # noqa: BLE001
                skipped.append((source.relative_to(ROOT).as_posix(), str(exc)))
    print(f'generated {generated} thumbnails')
    if skipped:
        print('skipped:')
        for name, reason in skipped:
            print(f'  {name}: {reason}')


if __name__ == '__main__':
    main()
