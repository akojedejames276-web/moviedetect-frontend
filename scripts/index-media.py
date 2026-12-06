"""Build small RGB fingerprints from artwork and the authorized sample clip."""
import io
import json
import subprocess
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parent.parent
art = root / "public/art"
images = {
    "rail-blade": "blade",
    "rail-dune": "dune",
    "rail-matrix": "matrix",
    "rail-maverick": "maverick",
    "hero": "blade",
    "maverick-backdrop": "maverick",
    "avatar-backdrop": "avatar",
    "dune-backdrop": "dune",
}

def signature(image):
    return list(image.convert("RGB").resize((12, 12), Image.Resampling.BILINEAR).tobytes())

artwork = []
for path in sorted(art.glob("*.jpg")):
    with Image.open(path) as image:
        artwork.append({"id": images.get(path.stem, path.stem), "rgb": signature(image)})

frames = []
for second in range(0, 25, 2):
    png = subprocess.check_output([
        "ffmpeg", "-loglevel", "error", "-ss", str(second), "-i",
        str(root / "public/sample.mp4"), "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"
    ])
    if png:
        with Image.open(io.BytesIO(png)) as image:
            frames.append({"id": "bunny", "rgb": signature(image)})

(root / "public/media-index.json").write_text(json.dumps({"poster": artwork, "video": frames}, separators=(",", ":")) + "\n")
