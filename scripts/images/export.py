#!/usr/bin/env python3
"""Rebuild committed public image exports; never alter authoring originals."""

from __future__ import annotations

import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "app/assets/images"
ORIGINALS = ROOT / "content/images/originals"
CONTENT = ROOT / "app/assets"
MANIFEST = ROOT / "config/image_variants.json"
# The fingerprint of the sources at the last export, so an unchanged tree needs no rebuild.
STAMP = ROOT / "config/image_sources.sha256"
PACKAGE_LOCK = ROOT / "package-lock.json"
RASTER = {".png", ".jpg", ".jpeg", ".webp"}
SVGO = ROOT / "node_modules/.bin/svgo"
FONT_DIR = Path("/usr/share/fonts/truetype/dejavu")
# Article screenshots are shown about 800 CSS pixels wide. Readers get a lossy
# copy sized for their screen; the full-resolution file is kept for enlarging.
ARTICLE_WIDTHS = (640, 960, 1440, 1920)
ARTICLE_MIN_WIDTH = 800


def is_logo(path: Path) -> bool:
    return not {"posts", "writeups", "variants"}.intersection(path.parts) and path.name not in {
        "profile.webp", "social-card.png"
    }


def save_webp(image: Image.Image, path: Path, *, lossless: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, "WEBP", quality=88, method=6, lossless=lossless, exact=True)


def export_logo(source: Path, manifest: dict, assets: Path | None = None) -> None:
    assets = assets or ASSETS
    relative = source.relative_to(ORIGINALS)
    target = assets / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(source) as original:
        original = ImageOps.exif_transpose(original).convert("RGBA")
        fallback = original.copy()
        fallback.thumbnail((384, 384), Image.Resampling.LANCZOS)
        fallback_export = fallback.convert("RGB") if target.suffix.lower() in {".jpg", ".jpeg"} else fallback
        fallback_export.save(target, optimize=True)
        variants = []
        # Detailed timeline artwork also supports high-density displays and zoom.
        bounds = (96, 192, 384, 768) if relative.parts[0] == "timeline" else (96, 192, 384)
        for bound in bounds:
            image = original.copy()
            image.thumbnail((bound, bound), Image.Resampling.LANCZOS)
            if variants and variants[-1]["width"] == image.width:
                continue
            name = re.sub(r"[^a-zA-Z0-9_.-]+", "-", relative.stem)
            logical = Path("variants") / relative.parent / f"{name}-{image.width}.webp"
            save_webp(image, assets / logical)
            variants.append({"path": logical.as_posix(), "width": image.width})
        manifest[relative.as_posix()] = {
            "src": variants[-1]["path"], "width": fallback.width,
            "height": fallback.height, "variants": variants,
        }


def export_article_variants(original: Image.Image, relative: Path, assets: Path, full: str) -> dict:
    largest = min(original.width, ARTICLE_WIDTHS[-1])
    # Skip a size that is nearly the largest one; it would save nothing.
    widths = sorted({bound for bound in ARTICLE_WIDTHS if bound < largest * 0.9} | {largest})
    source = original.convert("RGBA" if "A" in original.getbands() or "transparency" in original.info else "RGB")
    name = re.sub(r"[^a-zA-Z0-9_.-]+", "-", relative.stem)
    variants = []
    for bound in widths:
        image = source if bound == source.width else source.resize(
            (bound, round(source.height * bound / source.width)), Image.Resampling.LANCZOS)
        logical = Path("variants") / relative.parent / f"{name}-{bound}.webp"
        (assets / logical).parent.mkdir(parents=True, exist_ok=True)
        image.save(assets / logical, "WEBP", quality=82, method=6)
        variants.append({"path": logical.as_posix(), "width": bound})
    # The default source suits browsers and feed readers that ignore srcset.
    default = next((variant for variant in reversed(variants) if variant["width"] <= 1440), variants[0])
    return {"src": default["path"], "full": full, "variants": variants}


def export_social_card(font_dir: Path, assets: Path | None = None) -> None:
    assets = assets or ASSETS
    image = Image.new("RGB", (1200, 630), "#102139")
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((36, 32, 1164, 598), radius=28, fill="#142f49", outline="#3b5d79", width=2)

    # Keep the avatar and text inside the central square for cropped thumbnails.
    center = image.width // 2
    with Image.open(assets / "landing/profile.webp") as source:
        avatar = ImageOps.fit(source.convert("RGB"), (208, 208), method=Image.Resampling.LANCZOS)
    left, top = center - avatar.width // 2, 78
    mask = Image.new("L", avatar.size)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, avatar.width - 1, avatar.height - 1), radius=24, fill=255)
    draw.rounded_rectangle((left - 3, top - 3, left + avatar.width + 2, top + avatar.height + 2),
                           radius=27, fill="#7dd3fc")
    image.paste(avatar, (left, top), mask)

    bold = str(font_dir / "DejaVuSans-Bold.ttf")
    regular = str(font_dir / "DejaVuSans.ttf")
    draw.text((center, 353), "Adrian Junge", anchor="mm", font=ImageFont.truetype(bold, 70), fill="#f1f7ff")
    draw.text((center, 421), "vurlo · KITCTF", anchor="mm", font=ImageFont.truetype(regular, 34), fill="#99dcfa")
    draw.text((center, 513), "CTF writeups, CVEs & bug bounties", anchor="mm",
              font=ImageFont.truetype(regular, 33), fill="#dae9f7")
    target = assets / "landing/social-card.png"
    target.parent.mkdir(parents=True, exist_ok=True)
    image.save(target, optimize=True)


def front_matter(path: Path) -> dict:
    """The scalar fields of an article's front matter; nested values are not needed here."""
    text = path.read_text(encoding="utf-8")
    if not text.startswith("---"):
        return {}
    fields = {}
    for line in text.split("---", 2)[1].splitlines():
        match = re.match(r"^([A-Za-z_]+):\s*(.+)$", line)
        if match:
            fields[match[1]] = match[2].strip().strip("\"'")
    return fields


def withheld(fields: dict) -> bool:
    return any(str(fields.get(key, "")).lower() in {"1", "true", "yes", "y", "on"} for key in ("hidden", "draft", "wip"))


def published_articles(content: Path) -> list[tuple[str, str, str]]:
    """(logical card path, kicker, title) for every published post and writeup."""
    articles = []
    for source in sorted((content / "blog/posts").glob("*.md")):
        fields = front_matter(source)
        if not withheld(fields):
            kicker = " · ".join(part for part in ("Blog", fields.get("category")) if part)
            articles.append((f"social/blog/{source.stem}.png", kicker, fields.get("title") or source.stem))
    catalogue = content / "ctf/ctfs.json"
    events = json.loads(re.sub(r"^\s*//.*$", "", catalogue.read_text(), flags=re.M)) if catalogue.is_file() else {}
    for name, event in events.items():
        if withheld(event):
            continue
        directory = event.get("directory") or name.lower()
        for source in sorted((content / "ctf/writeups" / directory).glob("*.md")):
            fields = front_matter(source)
            if withheld(fields):
                continue
            slug = re.sub(r"[ _+]+", "-", source.stem.lower())
            competition = " ".join(part for part in (fields.get("ctf") or name, fields.get("ctf_year")) if part)
            articles.append((f"social/ctf/{directory}/{slug}.png", f"CTF writeup · {competition}", fields.get("title") or source.stem))
    return articles


def wrap_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, width: int) -> list[str]:
    lines, line = [], ""
    for word in text.split():
        candidate = f"{line} {word}".strip()
        if line and draw.textlength(candidate, font=font) > width:
            lines.append(line)
            line = word
        else:
            line = candidate
    return lines + [line] if line else lines


def export_article_cards(font_dir: Path, assets: Path | None = None) -> None:
    """A 1200×630 link preview per article: what it is, its title, and whose site."""
    assets = assets or ASSETS
    bold, regular = str(font_dir / "DejaVuSans-Bold.ttf"), str(font_dir / "DejaVuSans.ttf")
    with Image.open(assets / "landing/profile.webp") as source:
        avatar = ImageOps.fit(source.convert("RGB"), (96, 96), method=Image.Resampling.LANCZOS)
    mask = Image.new("L", avatar.size)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, avatar.width - 1, avatar.height - 1), radius=16, fill=255)
    for logical, kicker, title in published_articles(CONTENT):
        image = Image.new("RGB", (1200, 630), "#102139")
        draw = ImageDraw.Draw(image)
        draw.rounded_rectangle((36, 32, 1164, 598), radius=28, fill="#142f49", outline="#3b5d79", width=2)
        draw.text((88, 118), kicker, anchor="ls", font=ImageFont.truetype(regular, 32), fill="#99dcfa")
        for size in (76, 66, 58, 50, 44):
            font = ImageFont.truetype(bold, size)
            lines = wrap_text(draw, title, font, 1024)
            if len(lines) <= 3:
                break
        for index, line in enumerate(lines[:4]):
            draw.text((88, 168 + index * round(size * 1.22)), line, font=font, fill="#f1f7ff")
        image.paste(avatar, (88, 462), mask)
        draw.text((208, 496), "Adrian Junge", anchor="ls", font=ImageFont.truetype(bold, 34), fill="#f1f7ff")
        draw.text((208, 542), "adrianjunge.de", anchor="ls", font=ImageFont.truetype(regular, 28), fill="#99dcfa")
        target = assets / logical
        target.parent.mkdir(parents=True, exist_ok=True)
        image.save(target, optimize=True)


def svg_dimensions(path: Path) -> tuple[int, int] | None:
    node = ET.parse(path).getroot()
    width, height = node.get("width", ""), node.get("height", "")
    if re.fullmatch(r"[\d.]+(?:px)?", width) and re.fullmatch(r"[\d.]+(?:px)?", height):
        return round(float(width.removesuffix("px"))), round(float(height.removesuffix("px")))
    viewbox = node.get("viewBox", "").replace(",", " ").split()
    return (round(float(viewbox[2])), round(float(viewbox[3]))) if len(viewbox) == 4 else None


def rebuild(assets: Path, font_dir: Path) -> dict:
    """Generate into a fresh directory, excluding previously generated variants."""
    for source in sorted(ASSETS.rglob("*")):
        relative = source.relative_to(ASSETS)
        if source.is_file() and relative.parts[0] not in {"variants", "social"}:
            target = assets / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)
    manifest = {}
    for source in sorted(ORIGINALS.rglob("*")):
        relative = source.relative_to(ORIGINALS)
        if source.suffix.lower() in RASTER and is_logo(relative):
            export_logo(source, manifest, assets)
        elif source.suffix.lower() == ".svg":
            if not SVGO.is_file():
                raise ValueError("Missing locked SVG optimizer; run npm ci first.")
            target = assets / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            subprocess.run([str(SVGO), str(source), "--output", str(target), "--quiet"], check=True)
    export_social_card(font_dir, assets)
    export_article_cards(font_dir, assets)
    for source in sorted(assets.rglob("*")):
        relative = source.relative_to(assets).as_posix()
        if relative in manifest or relative.startswith("variants/"):
            continue
        if source.suffix.lower() in RASTER:
            with Image.open(source) as original:
                if original.format != Image.registered_extensions()[source.suffix.lower()]:
                    raise ValueError(f"Incorrect image extension: {relative}")
                width, height = original.size
                target = source
                if source.suffix == ".png" and {"posts", "writeups"}.intersection(source.parts):
                    buffer = io.BytesIO()
                    original.save(buffer, "WEBP", lossless=True, method=6, exact=True)
                    if buffer.tell() < source.stat().st_size:
                        target = assets / "variants" / Path(relative).with_suffix(".webp")
                        target.parent.mkdir(parents=True, exist_ok=True)
                        target.write_bytes(buffer.getvalue())
                descriptor = {"src": target.relative_to(assets).as_posix(), "width": width, "height": height}
                if {"posts", "writeups"}.intersection(source.parts) and width >= ARTICLE_MIN_WIDTH \
                        and not getattr(original, "is_animated", False):
                    descriptor.update(export_article_variants(original, Path(relative), assets, descriptor["src"]))
                manifest[relative] = descriptor
        elif source.suffix.lower() == ".svg":
            dimensions = svg_dimensions(source)
            if not dimensions or min(dimensions) <= 0:
                raise ValueError(f"SVG needs positive intrinsic dimensions or a viewBox: {relative}")
            manifest[relative] = {"src": relative, "width": dimensions[0], "height": dimensions[1]}
    return manifest


def exported_from_original(relative: Path) -> bool:
    """Whether the published file at this path is rebuilt from an authoring original."""
    original = ORIGINALS / relative
    suffix = original.suffix.lower()
    return original.is_file() and (suffix == ".svg" or (suffix in RASTER and is_logo(relative)))


def svgo_version() -> str:
    try:
        return json.loads(PACKAGE_LOCK.read_text())["packages"]["node_modules/svgo"]["version"]
    except (OSError, KeyError, ValueError):
        return ""


def source_fingerprint() -> str:
    """One digest of everything in the repository the exports are made from.

    Rebuilding takes minutes; comparing this with the digest recorded by the
    last export tells in well under a second whether a rebuild is needed.
    Generated files are left out, so the digest does not depend on the encoder.
    """
    digest = hashlib.sha256()

    def add(label: str, data: bytes) -> None:
        digest.update(f"{label}\0{hashlib.sha256(data).hexdigest()}\n".encode())

    for source in sorted(ORIGINALS.rglob("*"), key=lambda path: path.as_posix()):
        if source.is_file():
            add(f"original:{source.relative_to(ORIGINALS).as_posix()}", source.read_bytes())
    for source in sorted(ASSETS.rglob("*"), key=lambda path: path.as_posix()):
        relative = source.relative_to(ASSETS)
        generated = relative.parts[0] in {"variants", "social"} or relative.as_posix() == "landing/social-card.png" \
            or exported_from_original(relative)
        if source.is_file() and source.suffix.lower() in RASTER | {".svg"} and not generated:
            add(f"asset:{relative.as_posix()}", source.read_bytes())
    # Link-preview cards are drawn from these fields, not from the articles' text.
    add("articles", json.dumps(published_articles(CONTENT), ensure_ascii=False).encode())
    add("script", Path(__file__).read_bytes())
    add("requirements", Path(__file__).with_name("requirements.txt").read_bytes())
    add("svgo", svgo_version().encode())
    return digest.hexdigest()


def sources_unchanged() -> bool:
    return STAMP.is_file() and STAMP.read_text().strip() == source_fingerprint()


def image_files(assets: Path) -> dict[str, Path]:
    return {path.relative_to(assets).as_posix(): path for path in assets.rglob("*")
            if path.is_file() and path.suffix.lower() in RASTER | {".svg"}}


def png_content(path: Path) -> tuple:
    """Compare lossless content, independent of the wheel's zlib implementation."""
    with Image.open(path) as image:
        if image.format != "PNG" or image.n_frames != 1:
            raise ValueError("Expected a static PNG export")
        image.verify()
    with Image.open(path) as image:
        pixels = image.tobytes()  # Load metadata following the image data, too.
        return image.mode, image.size, image.info, image.getpalette(), pixels


def equivalent_export(expected: Path, published: Path) -> bool:
    if expected.read_bytes() == published.read_bytes():
        return True
    if expected.suffix.lower() != ".png":
        return False
    # Pillow's Python wheels can bundle zlib or zlib-ng. Their compressed PNG
    # bytes differ even with the same Pillow version and identical pixels.
    try:
        return png_content(expected) == png_content(published)
    except (OSError, SyntaxError, ValueError):
        return False


def compare_exports(expected: Path, manifest: dict) -> None:
    published_manifest = json.loads(MANIFEST.read_text())
    issues = []
    missing = sorted(manifest.keys() - published_manifest.keys())
    extra = sorted(published_manifest.keys() - manifest.keys())
    changed = sorted(key for key in manifest.keys() & published_manifest.keys()
                     if manifest[key] != published_manifest[key])
    for label, paths in (("Missing manifest entries", missing), ("Unexpected manifest entries", extra),
                         ("Outdated image descriptors", changed)):
        if paths:
            issues.append(f"{label}: {', '.join(paths)}")
    expected_files, published_files = image_files(expected), image_files(ASSETS)
    for logical, path in expected_files.items():
        published = published_files.get(logical)
        if published is None:
            issues.append(f"Missing image export: {logical}")
        elif not equivalent_export(path, published):
            issues.append(f"Stale image export: {logical}")
    for logical in sorted(published_files.keys() - expected_files.keys()):
        issues.append(f"Orphan image export: {logical}")
    if issues:
        raise ValueError("\n".join(issues) + "\nRun scripts/images/export.py with the locked dependencies to regenerate exports.")


def check(font_dir: Path = FONT_DIR) -> None:
    with tempfile.TemporaryDirectory(prefix="image-exports-check-") as directory:
        expected = Path(directory)
        manifest = rebuild(expected, font_dir)
        compare_exports(expected, manifest)
    print(f"Verified {len(manifest)} image descriptors and reproducible image exports.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Rebuild in a temporary directory and compare every descriptor and export without writing to the repository.")
    parser.add_argument("--quick-check", action="store_true", help="Only compare the sources with the fingerprint the last export recorded. Takes well under a second and rebuilds nothing.")
    parser.add_argument("--if-changed", action="store_true", help="Export only when a source changed since the last export.")
    parser.add_argument("--font-dir", type=Path, default=FONT_DIR)
    args = parser.parse_args()
    stale = f"Image sources changed since the last export ({STAMP.name} no longer matches them). Run bin/generate."
    current = "Image exports are current: no source changed since the last export."
    if args.quick_check:
        if not sources_unchanged():
            sys.exit(stale)
        print(current)
        return
    if args.check:
        check(args.font_dir)
        if not sources_unchanged():
            sys.exit(stale)
        return
    if args.if_changed and sources_unchanged():
        print(current)
        return
    if not all((args.font_dir / font).is_file() for font in ("DejaVuSans.ttf", "DejaVuSans-Bold.ttf")):
        sys.exit(f"DejaVu Sans fonts not found in {args.font_dir}. Install them or pass --font-dir.")
    with tempfile.TemporaryDirectory(prefix="image-exports-") as directory:
        expected = Path(directory)
        manifest = rebuild(expected, args.font_dir)
        expected_files = image_files(expected)
        for logical in image_files(ASSETS).keys() - expected_files.keys():
            (ASSETS / logical).unlink()
        for logical, source in expected_files.items():
            target = ASSETS / logical
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)
        MANIFEST.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n")
        STAMP.write_text(source_fingerprint() + "\n")
    print(f"Exported {len(manifest)} image descriptors and their public images.")


if __name__ == "__main__":
    main()
