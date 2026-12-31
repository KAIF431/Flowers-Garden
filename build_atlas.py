import os
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance

BRAIN_DIR = r"C:\Users\Windows 10 Pro\.gemini\antigravity\brain\126739ad-fccb-462a-8f46-1a37127bcfbf"
OUT_DIR = r"C:\flower-garden\assets"
os.makedirs(OUT_DIR, exist_ok=True)

GRIDS = [
    os.path.join(BRAIN_DIR, "grid1_isolated_1798711360222.jpg"),
    os.path.join(BRAIN_DIR, "grid2_isolated_1798711365583.jpg"),
    os.path.join(BRAIN_DIR, "flower_grid3_1798711356051.jpg"),
    os.path.join(BRAIN_DIR, "grid4_1798711339886.jpg"),
]

CELL_SIZE = 512
ATLAS_SIZE = 2048  # 4x4 grid of 512x512 sprites


def remove_black_bg(pil_img: Image.Image) -> Image.Image:
    """Convert studio pitch-black background to smooth alpha transparency without dark halos."""
    arr = np.array(pil_img.convert("RGB"), dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    max_c = np.maximum(np.maximum(r, g), b)
    min_c = np.minimum(np.minimum(r, g), b)
    sat = max_c - min_c
    score = max_c + sat * 0.55

    # Tighter threshold to eliminate dark studio fringe completely
    alpha = np.clip((score - 24.0) / 34.0, 0.0, 1.0)

    # Erode 1px on binary mask to strip dark outline ring, then soften
    alpha_img = Image.fromarray((alpha * 255).astype(np.uint8), mode="L")
    eroded = alpha_img.filter(ImageFilter.MinFilter(3))
    soft_alpha = eroded.filter(ImageFilter.GaussianBlur(radius=0.7))
    alpha_f = np.array(soft_alpha, dtype=np.float32) / 255.0

    # Color decontamination: replace dark edge pixels with nearby opaque colors
    blurred_rgb = np.array(pil_img.filter(ImageFilter.GaussianBlur(radius=3)), dtype=np.float32)
    edge_mask = (alpha_f > 0.01) & (alpha_f < 0.92)
    out_rgb = arr.copy()
    out_rgb[edge_mask] = np.clip(blurred_rgb[edge_mask] * 1.18, 0, 255)

    rgba = np.dstack([out_rgb.astype(np.uint8), (alpha_f * 255).astype(np.uint8)])
    return Image.fromarray(rgba, mode="RGBA")


def center_and_bottom_align(sprite: Image.Image, target_size: int = CELL_SIZE) -> Image.Image:
    """Crop tight bounding box and align bottom-center so flower stems anchor to ground."""
    bbox = sprite.getbbox()
    if not bbox:
        return Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    cropped = sprite.crop(bbox)
    cw, ch = cropped.size

    # Scale to fit nicely inside 90% of cell
    max_dim = int(target_size * 0.90)
    scale = min(max_dim / cw, max_dim / ch)
    nw, nh = max(1, int(cw * scale)), max(1, int(ch * scale))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    paste_x = (target_size - nw) // 2
    paste_y = target_size - nh - int(target_size * 0.02)  # anchor near bottom
    canvas.paste(resized, (paste_x, paste_y), resized)
    return canvas


def make_night_twin(day_sprite: Image.Image) -> Image.Image:
    """Create a bioluminescent glowing night version of the flower sprite."""
    arr = np.array(day_sprite, dtype=np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]

    # Identify petals/bright parts vs green foliage
    is_green = (g > r * 1.08) & (g > b * 1.08)
    petal_mask = (~is_green).astype(np.float32)

    # Moonlit cool tint on leaves, luminous glow on petals
    nr = np.where(is_green, r * 0.32, np.clip(r * 1.28 + 25, 0, 255))
    ng = np.where(is_green, g * 0.45 + 8, np.clip(g * 1.22 + 20, 0, 255))
    nb = np.where(is_green, b * 0.55 + 18, np.clip(b * 1.35 + 42, 0, 255))

    night_arr = np.dstack([nr, ng, nb, a]).astype(np.uint8)
    night_img = Image.fromarray(night_arr, mode="RGBA")

    # Add soft bloom halo around petals
    glow_layer = Image.fromarray(
        np.dstack([
            (nr * petal_mask).astype(np.uint8),
            (ng * petal_mask).astype(np.uint8),
            (nb * petal_mask).astype(np.uint8),
            (a * petal_mask * 0.55).astype(np.uint8),
        ]),
        mode="RGBA",
    ).filter(ImageFilter.GaussianBlur(radius=8))

    combined = Image.alpha_composite(glow_layer, night_img)
    return combined


def build_meadow_ground(path: str, size: int = 512):
    """Generate a rich, seamless organic soil & moss ground texture."""
    rng = np.random.default_rng(42)
    base = np.zeros((size, size, 3), dtype=np.float32)
    base[:, :, 0] = 28
    base[:, :, 1] = 54
    base[:, :, 2] = 24

    # Multi-scale organic noise
    for scale, amp in [(16, 14), (64, 10), (128, 7)]:
        small = rng.normal(0, amp, (scale, scale, 3))
        noise_img = Image.fromarray(np.clip(small + 128, 0, 255).astype(np.uint8)).resize(
            (size, size), Image.Resampling.BICUBIC
        )
        base += np.array(noise_img, dtype=np.float32) - 128.0

    # Subtle clover/grass speckles
    base[:, :, 1] += rng.normal(0, 6, (size, size))
    out = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))
    out.save(path, quality=92)


def main():
    day_atlas = Image.new("RGBA", (ATLAS_SIZE, ATLAS_SIZE), (0, 0, 0, 0))
    night_atlas = Image.new("RGBA", (ATLAS_SIZE, ATLAS_SIZE), (0, 0, 0, 0))

    idx = 0
    for grid_path in GRIDS:
        img = Image.open(grid_path).convert("RGB")
        w, h = img.size
        hw, hh = w // 2, h // 2
        quads = [
            img.crop((0, 0, hw, hh)),
            img.crop((hw, 0, w, hh)),
            img.crop((0, hh, hw, h)),
            img.crop((hw, hh, w, h)),
        ]
        for q in quads:
            # Trim 2% border to avoid any edge artifact
            qw, qh = q.size
            m = int(min(qw, qh) * 0.02)
            q = q.crop((m, m, qw - m, qh - m))

            clean = remove_black_bg(q)
            aligned = center_and_bottom_align(clean, CELL_SIZE)
            night_twin = make_night_twin(aligned)

            col = idx % 4
            row = idx // 4
            day_atlas.paste(aligned, (col * CELL_SIZE, row * CELL_SIZE), aligned)
            night_atlas.paste(night_twin, (col * CELL_SIZE, row * CELL_SIZE), night_twin)
            idx += 1

    day_path = os.path.join(OUT_DIR, "flowers_atlas.png")
    night_path = os.path.join(OUT_DIR, "flowers_night_atlas.png")
    ground_path = os.path.join(OUT_DIR, "meadow_ground.jpg")

    day_atlas.save(day_path, optimize=True)
    night_atlas.save(night_path, optimize=True)
    build_meadow_ground(ground_path)
    print(f"Built {idx} sprites into {day_path}, {night_path}, and {ground_path}")


if __name__ == "__main__":
    main()
