"""Arrange the frame reviews, or another frame directory, for visual inspection."""

from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageFont

FOLDER = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "output" / "review"
TILES = sorted(FOLDER.glob("frame-*.png"))
WIDTH, HEIGHT, COLUMNS = 448, 252, 3
GAP, LABEL_HEIGHT, PAGE = 12, 27, 9

for index in range(0, len(TILES), PAGE):
    paths = TILES[index:index + PAGE]
    rows = (len(paths) + COLUMNS - 1) // COLUMNS
    canvas = Image.new("RGB", (COLUMNS * (WIDTH + GAP) + GAP, rows * (HEIGHT + LABEL_HEIGHT + GAP) + GAP), "#101724")
    draw = ImageDraw.Draw(canvas)
    for position, file in enumerate(paths):
        x = GAP + position % COLUMNS * (WIDTH + GAP)
        y = GAP + position // COLUMNS * (HEIGHT + LABEL_HEIGHT + GAP)
        with Image.open(file) as source:
            canvas.paste(source.resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS), (x, y))
        draw.text((x + 6, y + HEIGHT + 5), file.stem.removeprefix("frame-") + " s", "#e5eefc", font=ImageFont.load_default(size=15))
    canvas.save(FOLDER / ("contact-" + str(index // PAGE + 1) + ".jpg"), quality=92)
