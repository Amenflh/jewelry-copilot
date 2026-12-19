"""Visual surface inspection of a jewelry piece from one photo.

HONEST SCOPE: this is classical image analysis (segmentation + local-contrast anomaly detection with numpy/scipy),
not a trained neural network. It finds dark surface defects (scratches, pits/porosity, stains) on a piece photographed
on a plain background, and says how reliable the photo itself is. It has been exercised on synthetic samples only; the
thresholds below are STARTING VALUES to calibrate on real workshop photos. It does not read serial numbers (no OCR),
and it never writes anything: the quality.check result is returned as a *proposal*."""
import base64
import io
import math
from dataclasses import dataclass

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps
from scipy import ndimage as ndi

MAX_BYTES = 6 * 1024 * 1024
MAX_SIDE = 640
Image.MAX_IMAGE_PIXELS = 40_000_000  # decompression-bomb guard

# Documented starting thresholds (calibrate on real photos)
K_SIGMA = 4.5            # a pixel is "dark anomalous" when residual < -K_SIGMA * robust sigma ...
MIN_DEPTH = 22.0         # ... AND at least this many grey levels darker than its surroundings
MIN_AREA_PX = 10         # ignore specks smaller than this
SCRATCH_ASPECT = 4.0     # elongation (major/minor) from which a defect is a scratch
SCRATCH_MIN_LEN_PX = 14
REJECT_AREA_PCT = 1.2    # defect area / piece area
REVIEW_AREA_PCT = 0.25
REVIEW_COUNT = 3
BLUR_MIN = 25.0          # variance of the Laplacian below this = too blurry to trust


class VisionError(ValueError):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


@dataclass
class Defect:
    kind: str
    bbox: tuple[int, int, int, int]
    area_px: int
    length_px: float
    depth: float

    def to_dict(self) -> dict:
        return {"kind": self.kind, "bbox": list(self.bbox), "area_px": self.area_px, "length_px": round(self.length_px, 1), "depth_levels": round(self.depth, 1)}


def decode(raw: bytes) -> Image.Image:
    if not raw:
        raise VisionError("empty_image")
    if len(raw) > MAX_BYTES:
        raise VisionError("image_too_large")
    try:
        im = Image.open(io.BytesIO(raw))
        fmt = (im.format or "").upper()
        if fmt not in ("PNG", "JPEG", "WEBP"):
            raise VisionError("unsupported_format")
        im = ImageOps.exif_transpose(im).convert("RGB")
    except VisionError:
        raise
    except Exception as exc:  # noqa: BLE001 - corrupt, truncated or hostile file
        raise VisionError("unreadable_image") from exc
    im.thumbnail((MAX_SIDE, MAX_SIDE))
    if min(im.size) < 64:
        raise VisionError("image_too_small")
    return im


def _otsu(values: np.ndarray) -> float:
    hist, edges = np.histogram(values, bins=128)
    p = hist.astype(float) / max(1, hist.sum())
    mids = (edges[:-1] + edges[1:]) / 2
    w0 = np.cumsum(p)
    m = np.cumsum(p * mids)
    mt = m[-1]
    with np.errstate(divide="ignore", invalid="ignore"):
        between = (mt * w0 - m) ** 2 / (w0 * (1 - w0))
    between = np.nan_to_num(between)
    return float(mids[int(np.argmax(between))])


def _segment(rgb: np.ndarray) -> np.ndarray:
    """Piece = pixels far from the background colour (estimated on the image border)."""
    h, w, _ = rgb.shape
    b = max(3, min(h, w) // 40)
    border = np.concatenate([rgb[:b].reshape(-1, 3), rgb[-b:].reshape(-1, 3), rgb[:, :b].reshape(-1, 3), rgb[:, -b:].reshape(-1, 3)])
    bg = np.median(border, axis=0)
    smooth = ndi.gaussian_filter(rgb, sigma=(1.2, 1.2, 0))
    dist = np.sqrt(((smooth - bg) ** 2).sum(axis=2))
    if dist.max() - dist.min() < 25:
        raise VisionError("no_piece_detected")
    mask = dist > max(_otsu(dist), 18.0)
    mask = ndi.binary_closing(mask, iterations=2)
    lab, n = ndi.label(mask)
    if n == 0:
        raise VisionError("no_piece_detected")
    sizes = ndi.sum(mask, lab, index=range(1, n + 1))
    keep = [i + 1 for i, s in enumerate(sizes) if s >= 0.25 * sizes.max()]
    mask = np.isin(lab, keep)
    mask = ndi.binary_fill_holes(mask) & mask | _small_holes(mask)
    frac = mask.mean()
    if frac < 0.02 or frac > 0.95:
        raise VisionError("no_piece_detected")
    return mask


def _small_holes(mask: np.ndarray) -> np.ndarray:
    """Holes smaller than 0.2 % of the image (a pit inside the metal) belong to the piece; large holes (a ring's bore) do not."""
    holes = ndi.binary_fill_holes(mask) & ~mask
    lab, n = ndi.label(holes)
    out = np.zeros_like(mask)
    limit = 0.002 * mask.size
    for i in range(1, n + 1):
        comp = lab == i
        if comp.sum() < limit:
            out |= comp
    return out


def image_quality(gray: np.ndarray, mask: np.ndarray) -> dict:
    lap = ndi.laplace(gray)
    sharp = float(lap[mask].var()) if mask.any() else 0.0
    vals = gray[mask]
    bright = float(vals.mean()) if vals.size else 0.0
    clipped = float((vals >= 250).mean() * 100) if vals.size else 0.0
    warnings = []
    if sharp < BLUR_MIN:
        warnings.append("blurry")
    if bright < 45:
        warnings.append("too_dark")
    if clipped > 12:
        warnings.append("overexposed")
    return {"sharpness": round(sharp, 1), "brightness": round(bright, 1), "clipped_pct": round(clipped, 2), "warnings": warnings, "reliable": not warnings}


def analyze(raw: bytes) -> dict:
    im = decode(raw)
    rgb = np.asarray(im, dtype=np.float32)
    gray = rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    mask = _segment(rgb)
    inner = ndi.binary_erosion(mask, iterations=4)  # skip the silhouette edge, where gradients are not defects
    # holes in `mask` (the bore of a ring, gaps between prongs) are background: erosion also keeps them away from the analysis
    if inner.sum() < 400:
        raise VisionError("no_piece_detected")

    # Local baseline = Gaussian average of the piece's own pixels (normalised convolution, background excluded)
    m = inner.astype(np.float32)
    base = ndi.gaussian_filter(gray * m, 7) / np.maximum(ndi.gaussian_filter(m, 7), 1e-3)
    resid = gray - base
    r_in = resid[inner]
    sigma = max(1.4826 * float(np.median(np.abs(r_in - np.median(r_in)))), 1.0)
    dark = inner & (resid < -max(K_SIGMA * sigma, MIN_DEPTH))
    dark = ndi.binary_closing(dark, structure=np.ones((3, 3)), iterations=1) & inner
    lab, n = ndi.label(dark, structure=np.ones((3, 3)))

    defects: list[Defect] = []
    for i, sl in enumerate(ndi.find_objects(lab), start=1):
        comp = lab[sl] == i
        area = int(comp.sum())
        if area < MIN_AREA_PX:
            continue
        ys, xs = np.nonzero(comp)
        pts = np.stack([xs, ys]).astype(float)
        cov = np.cov(pts) if area > 2 else np.eye(2)
        ev = np.sort(np.maximum(np.linalg.eigvalsh(cov), 1e-6))
        major, minor = 4 * math.sqrt(ev[1]), max(4 * math.sqrt(ev[0]), 1.0)
        depth = float(-resid[sl][comp].min())
        if major / minor >= SCRATCH_ASPECT and major >= SCRATCH_MIN_LEN_PX:
            kind = "scratch"
        elif area >= 0.004 * inner.sum():
            kind = "stain"
        else:
            kind = "pit"
        y0, y1, x0, x1 = sl[0].start, sl[0].stop, sl[1].start, sl[1].stop
        defects.append(Defect(kind, (x0, y0, x1, y1), area, major, depth))
    defects.sort(key=lambda d: -d.area_px)

    piece_px = int(inner.sum())
    area_pct = sum(d.area_px for d in defects) / piece_px * 100
    quality = image_quality(gray, inner)
    verdict = "pass"
    if area_pct >= REJECT_AREA_PCT:
        verdict = "reject"
    elif area_pct >= REVIEW_AREA_PCT or len(defects) >= REVIEW_COUNT:
        verdict = "review"
    if verdict == "pass" and not quality["reliable"]:
        verdict = "review"  # a clean verdict on an unreliable photo is not trustworthy
    score = max(0.0, 100.0 - 25.0 * area_pct - 3.0 * len(defects))
    kinds = {k: sum(d.kind == k for d in defects) for k in ("scratch", "pit", "stain")}
    return {
        "verdict": verdict, "score": round(score, 1), "defect_count": len(defects), "defect_area_pct": round(area_pct, 3), "by_kind": kinds,
        "defects": [d.to_dict() for d in defects[:40]], "piece_area_px": piece_px, "image_size": list(im.size), "image_quality": quality,
        "annotated_png": _annotate(im, mask, defects, verdict),
        "method": {"type": "classical_image_analysis", "trained_model": False, "serial_ocr": False,
                   "formula": "dark residual vs local baseline < -max(4.5 x robust sigma, 22 levels); area% = sum(defect px) / piece px x 100; "
                              "reject >= 1.2 %, review >= 0.25 % or >= 3 defects or unreliable photo",
                   "thresholds": {"k_sigma": K_SIGMA, "min_depth_levels": MIN_DEPTH, "reject_area_pct": REJECT_AREA_PCT, "review_area_pct": REVIEW_AREA_PCT, "review_count": REVIEW_COUNT}},
    }


def _annotate(im: Image.Image, mask: np.ndarray, defects: list[Defect], verdict: str) -> str:
    out = im.copy()
    edge = mask & ~ndi.binary_erosion(mask, iterations=2)
    px = np.asarray(out).copy()
    px[edge] = (230, 199, 118)
    out = Image.fromarray(px)
    dr = ImageDraw.Draw(out)
    col = {"scratch": (255, 90, 70), "pit": (255, 170, 40), "stain": (80, 170, 255)}
    for i, d in enumerate(defects[:40], start=1):
        x0, y0, x1, y1 = d.bbox
        c = col[d.kind]
        dr.rectangle((x0 - 3, y0 - 3, x1 + 3, y1 + 3), outline=c, width=2)
        dr.text((x0 - 3, max(0, y0 - 14)), str(i), fill=c)
    buf = io.BytesIO()
    out.save(buf, "PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


# ---------------------------------------------------------------- synthetic samples (so the feature can be tried without a photo)
SAMPLES = ("clean", "scratched", "pitted", "damaged")
_SAMPLE_CACHE: dict[str, bytes] = {}


def sample_png(name: str) -> bytes:
    """Deterministic synthetic ring photo: gold annulus with shading and a specular glint on a dark studio background."""
    if name not in SAMPLES:
        raise VisionError("unknown_sample")
    if name in _SAMPLE_CACHE:
        return _SAMPLE_CACHE[name]
    rng = np.random.default_rng({"clean": 11, "scratched": 22, "pitted": 33, "damaged": 44}[name])
    n = 480
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    cx = cy = n / 2
    r = np.hypot(xx - cx, yy - cy)
    th = np.arctan2(yy - cy, xx - cx)
    r0, r1 = 120.0, 190.0
    rm, w = (r0 + r1) / 2, (r1 - r0) / 2
    across = np.clip(1 - ((r - rm) / w) ** 2, 0, 1)
    shade = 0.72 + 0.20 * np.cos(th - 0.9) + 0.14 * across
    gold = np.array([214, 172, 72], dtype=np.float32)
    img = shade[..., None] * gold
    glint = np.exp(-(((th + 0.9 + math.pi) % (2 * math.pi) - math.pi) / 0.18) ** 2) * across * 70
    img = img + glint[..., None]
    alpha = np.clip((r - r0) / 1.5, 0, 1) * np.clip((r1 - r) / 1.5, 0, 1)
    bg = np.full((n, n, 3), (28, 34, 46), dtype=np.float32) + rng.normal(0, 1.2, (n, n, 1))
    img = img * alpha[..., None] + bg * (1 - alpha[..., None]) + rng.normal(0, 1.6, (n, n, 1))
    im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    dr = ImageDraw.Draw(im)
    dark = (96, 70, 30)

    def arc_scratch(a0: float, a1: float, rad: float, wd: int) -> None:
        pts = [(cx + rad * math.cos(a), cy + rad * math.sin(a)) for a in np.linspace(a0, a1, 24)]
        dr.line(pts, fill=dark, width=wd)

    if name == "scratched":
        arc_scratch(0.2, 0.75, 150, 2); arc_scratch(2.1, 2.6, 165, 1); dr.line((cx - 40, cy + 128, cx + 30, cy + 168), fill=dark, width=2)
    if name == "damaged":
        arc_scratch(0.1, 1.0, 150, 5); arc_scratch(2.0, 2.9, 160, 4); arc_scratch(3.6, 4.4, 140, 3)
        for ang, rad, rr in ((0.5, 140, 8), (1.7, 170, 9), (3.4, 150, 7), (4.4, 165, 8), (5.6, 150, 7)):
            x, y = cx + rad * math.cos(ang), cy + rad * math.sin(ang)
            dr.ellipse((x - rr, y - rr, x + rr, y + rr), fill=(70, 50, 22))
    if name == "pitted":
        for ang, rad, rr in ((0.5, 140, 4), (1.7, 170, 5), (3.4, 150, 3), (4.4, 165, 4)):
            x, y = cx + rad * math.cos(ang), cy + rad * math.sin(ang)
            dr.ellipse((x - rr, y - rr, x + rr, y + rr), fill=(70, 50, 22))
        arc_scratch(5.0, 5.4, 150, 2)
    im = im.filter(ImageFilter.GaussianBlur(0.6))
    buf = io.BytesIO()
    im.save(buf, "PNG")
    _SAMPLE_CACHE[name] = buf.getvalue()
    return _SAMPLE_CACHE[name]
