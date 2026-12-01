"""יוצר את קובצי ה-PNG של סמל האפליקציה (נדרשים להתקנה באנדרואיד ובווינדוס).
הרצה: python tools/make_icons.py
"""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "icons"
BLUE, WHITE, CLIP, TEAL = "#1f5f8b", "#ffffff", "#cfe3f2", "#2a9d8f"


def draw(size: int, maskable: bool = False) -> Image.Image:
    s = size / 512
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, size, size], fill=BLUE)
        k, off = 0.78, size * 0.11  # תוכן בתוך האזור הבטוח
    else:
        d.rounded_rectangle([0, 0, size, size], radius=112 * s, fill=BLUE)
        k, off = 1.0, 0
    t = lambda v: off + v * s * k
    d.rounded_rectangle([t(150), t(142), t(362), t(408)], radius=26 * s * k, fill=WHITE)
    d.rounded_rectangle([t(206), t(118), t(306), t(168)], radius=16 * s * k, fill=CLIP)
    d.rectangle([t(232), t(222), t(280), t(358)], fill=TEAL)
    d.rectangle([t(188), t(266), t(324), t(314)], fill=TEAL)
    return img


if __name__ == "__main__":
    draw(192).save(OUT / "icon-192.png")
    draw(512).save(OUT / "icon-512.png")
    draw(512, maskable=True).save(OUT / "icon-maskable-512.png")
    print("icons written to", OUT)
