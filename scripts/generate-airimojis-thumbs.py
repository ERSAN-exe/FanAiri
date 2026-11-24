"""Generate static first-frame previews for Airi GIF downloads.

Run after adding GIF files:
    python3 scripts/generate-airimojis-thumbs.py

The friends page only requests these WebP thumbnails; the original GIF is
downloaded only when the user clicks a card.
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = ROOT / 'res' / 'items' / 'airimojis'
OUT_DIR = SRC_DIR / 'thumbs'


def main():
    OUT_DIR.mkdir(exist_ok=True)
    generated = 0
    skipped = []
    for gif in sorted(SRC_DIR.glob('*.gif')):
        target = OUT_DIR / f'{gif.stem}.webp'
        try:
            with Image.open(gif) as image:
                image.seek(0)
                frame = image.convert('RGBA')
                frame.thumbnail((180, 180), Image.Resampling.LANCZOS)
                frame.save(target, 'WEBP', quality=82, method=6)
            generated += 1
        except Exception as exc:  # noqa: BLE001
            skipped.append((gif.name, str(exc)))
    print(f'generated {generated} thumbnails')
    if skipped:
        print('skipped:')
        for name, reason in skipped:
            print(f'  {name}: {reason}')


if __name__ == '__main__':
    main()
