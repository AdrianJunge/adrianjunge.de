"""Small authoring regressions; published exports are checked by --check."""

from pathlib import Path
import contextlib
import io
import json
import sys
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image, PngImagePlugin

import export


class ImageExportTest(unittest.TestCase):
    def setUp(self):
        # Article cards are generated from the site content; isolate the tests from it.
        self.content = tempfile.TemporaryDirectory()
        self.content_patch = patch.object(export, "CONTENT", Path(self.content.name))
        self.content_patch.start()

    def tearDown(self):
        self.content_patch.stop()
        self.content.cleanup()

    def fixture(self, root):
        originals, assets = root / "originals", root / "assets"
        source = originals / "example.png"
        originals.mkdir()
        assets.mkdir()
        Image.new("RGB", (32, 16), "red").save(source)
        (assets / "landing").mkdir()
        Image.new("RGB", (128, 128), "gold").save(assets / "landing/profile.webp")
        manifest = root / "manifest.json"
        return originals, assets, source, manifest

    def publish_fixture(self, root):
        output = root / "rebuilt"
        manifest = export.rebuild(output, export.FONT_DIR)
        for logical, source in export.image_files(output).items():
            target = export.ASSETS / logical
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(source.read_bytes())
        export.MANIFEST.write_text(json.dumps(manifest))
        return manifest

    def test_check_rebuilds_without_modifying_sources_or_published_exports(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets, source, manifest = self.fixture(root)
            with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets), patch.object(export, "MANIFEST", manifest):
                self.publish_fixture(root)
                before = {path: path.read_bytes() for path in root.rglob("*") if path.is_file()}
                export.check()
                self.assertEqual(before, {path: path.read_bytes() for path in root.rglob("*") if path.is_file()})

    def test_missing_manifest_entry_fails_even_when_images_exist(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets, source, manifest = self.fixture(root)
            with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets), patch.object(export, "MANIFEST", manifest):
                descriptors = self.publish_fixture(root)
                del descriptors["example.png"]
                manifest.write_text(json.dumps(descriptors))
                with self.assertRaisesRegex(ValueError, "Missing manifest entries: example.png"):
                    export.check()

    def test_changed_profile_avatar_invalidates_the_social_card(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets, _, manifest = self.fixture(root)
            with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets), patch.object(export, "MANIFEST", manifest):
                self.publish_fixture(root)
                Image.new("RGB", (128, 128), "navy").save(assets / "landing/profile.webp")
                with self.assertRaisesRegex(ValueError, "Stale image export: landing/social-card.png"):
                    export.check()

    def test_same_dimensions_changed_original_fails_until_exports_are_rebuilt(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets, source, manifest = self.fixture(root)
            with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets), patch.object(export, "MANIFEST", manifest):
                self.publish_fixture(root)
                Image.new("RGB", (32, 16), "blue").save(source)
                with self.assertRaisesRegex(ValueError, "Stale image export: example.png"):
                    export.check()

    def test_identical_png_content_with_different_compression_passes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets, source, manifest = self.fixture(root)
            with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets), patch.object(export, "MANIFEST", manifest):
                self.publish_fixture(root)
                published = assets / "example.png"
                before = published.read_bytes()
                with Image.open(published) as image:
                    image.save(root / "uncompressed.png", compress_level=0)
                published.write_bytes((root / "uncompressed.png").read_bytes())
                self.assertNotEqual(before, published.read_bytes())
                export.check()

    def test_identical_png_pixels_with_changed_metadata_fail(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets, source, manifest = self.fixture(root)
            with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets), patch.object(export, "MANIFEST", manifest):
                self.publish_fixture(root)
                published = assets / "example.png"
                metadata = PngImagePlugin.PngInfo()
                metadata.add_text("Description", "changed metadata")
                with Image.open(published) as image:
                    image.save(root / "changed.png", pnginfo=metadata)
                published.write_bytes((root / "changed.png").read_bytes())
                with self.assertRaisesRegex(ValueError, "Stale image export: example.png"):
                    export.check()

    def test_corrupt_png_is_not_accepted_as_a_compression_difference(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            original, corrupt = root / "expected.png", root / "corrupt.png"
            Image.new("RGBA", (32, 16), "red").save(original)
            contents = bytearray(original.read_bytes())
            # Damage an IDAT checksum while leaving the compressed pixels intact.
            chunk = contents.index(b"IDAT")
            size = int.from_bytes(contents[chunk - 4:chunk], "big")
            contents[chunk + 4 + size] ^= 1
            corrupt.write_bytes(contents)
            self.assertFalse(export.equivalent_export(original, corrupt))

    def test_wide_article_screenshots_get_lossy_sizes_and_keep_their_full_resolution(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets, _, manifest = self.fixture(root)
            (assets / "writeups/demo").mkdir(parents=True)
            Image.effect_noise((1500, 300), 40).convert("RGB").save(assets / "writeups/demo/wide.png")
            Image.new("RGB", (700, 300), "red").save(assets / "writeups/demo/narrow.png")
            with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets), patch.object(export, "MANIFEST", manifest):
                descriptors = self.publish_fixture(root)
                wide = descriptors["writeups/demo/wide.png"]
                self.assertEqual([640, 960, 1500], [variant["width"] for variant in wide["variants"]])
                self.assertEqual("variants/writeups/demo/wide-960.webp", wide["src"])
                self.assertEqual((1500, 300), (wide["width"], wide["height"]))
                with Image.open(assets / wide["full"]) as full:
                    self.assertEqual((1500, 300), full.size)
                for variant in wide["variants"]:
                    with Image.open(assets / variant["path"]) as image:
                        self.assertEqual(variant["width"], image.width)
                self.assertLess((assets / wide["variants"][-1]["path"]).stat().st_size, (assets / wide["full"]).stat().st_size)
                self.assertNotIn("variants", descriptors["writeups/demo/narrow.png"])
                self.assertNotIn("full", descriptors["writeups/demo/narrow.png"])
                export.check()

    def test_published_articles_get_a_link_preview_card_and_withheld_ones_do_not(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets, _, manifest = self.fixture(root)
            content = Path(self.content.name)
            (content / "blog/posts").mkdir(parents=True)
            (content / "ctf/writeups/demo").mkdir(parents=True)
            (content / "ctf/writeups/secret").mkdir(parents=True)
            (content / "blog/posts/first-post.md").write_text('---\ntitle: "A fairly long title that needs to wrap onto a second line"\ncategory: Algorithms\n---\nBody\n')
            (content / "blog/posts/draft-post.md").write_text("---\ntitle: Draft\ndraft: true\n---\nBody\n")
            (content / "ctf/writeups/demo/Space Writeup.md").write_text("---\ntitle: Space Writeup\nctf: DemoCTF\nctf_year: 2025\n---\nBody\n")
            (content / "ctf/writeups/demo/Hidden.md").write_text("---\ntitle: Hidden\nhidden: true\n---\nBody\n")
            (content / "ctf/writeups/secret/Leaked.md").write_text("---\ntitle: Leaked\n---\nBody\n")
            (content / "ctf/ctfs.json").write_text(json.dumps({"DEMO": {"directory": "demo"}, "SECRET": {"directory": "secret", "hidden": True}}))
            with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets), patch.object(export, "MANIFEST", manifest):
                descriptors = self.publish_fixture(root)
                cards = sorted(key for key in descriptors if key.startswith("social/"))
                self.assertEqual(["social/blog/first-post.png", "social/ctf/demo/space-writeup.png"], cards)
                for card in cards:
                    self.assertEqual((1200, 630), (descriptors[card]["width"], descriptors[card]["height"]))
                export.check()
                (content / "blog/posts/first-post.md").write_text("---\ntitle: Renamed\n---\nBody\n")
                with self.assertRaisesRegex(ValueError, "Stale image export: social/blog/first-post.png"):
                    export.check()

    def test_changed_screenshot_fails_when_its_lossless_variant_is_stale(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets, source, manifest = self.fixture(root)
            screenshot = assets / "posts/screenshot.png"
            screenshot.parent.mkdir()
            Image.new("RGB", (400, 400), "red").save(screenshot)
            with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets), patch.object(export, "MANIFEST", manifest):
                self.publish_fixture(root)
                Image.new("RGB", (400, 400), "blue").save(screenshot)
                with self.assertRaisesRegex(ValueError, "Stale image export: variants/posts/screenshot.webp"):
                    export.check()

    def test_new_asset_missing_variant_and_orphan_variant_are_reported(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets, source, manifest = self.fixture(root)
            with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets), patch.object(export, "MANIFEST", manifest):
                self.publish_fixture(root)
                Image.new("RGB", (30, 30), "green").save(assets / "new.png")
                (assets / "variants/example-32.webp").unlink()
                Image.new("RGB", (30, 30), "green").save(assets / "variants/orphan.webp")
                with self.assertRaises(ValueError) as failure:
                    export.check()
                self.assertIn("Missing manifest entries: new.png", str(failure.exception))
                self.assertIn("Missing image export: variants/example-32.webp", str(failure.exception))
                self.assertIn("Orphan image export: variants/orphan.webp", str(failure.exception))

    def test_changed_svg_original_fails_even_when_dimensions_are_unchanged(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets, source, manifest = self.fixture(root)
            vector = originals / "icon.svg"
            vector.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path fill="red" d="M0 0h10v10H0z"/></svg>')
            with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets), patch.object(export, "MANIFEST", manifest):
                self.publish_fixture(root)
                vector.write_text(vector.read_text().replace('fill="red"', 'fill="blue"'))
                with self.assertRaisesRegex(ValueError, "Stale image export: icon.svg"):
                    export.check()

    def test_incorrect_file_extension_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets, source, manifest = self.fixture(root)
            screenshot = assets / "posts/wrong.png"
            screenshot.parent.mkdir()
            Image.new("RGB", (30, 30), "green").save(screenshot, format="JPEG")
            with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets):
                with self.assertRaisesRegex(ValueError, "Incorrect image extension: posts/wrong.png"):
                    export.rebuild(root / "rebuilt", export.FONT_DIR)

    def test_svg_without_dimensions_cannot_silently_escape_the_manifest(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets, source, manifest = self.fixture(root)
            (assets / "unsized.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/></svg>')
            with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets):
                with self.assertRaisesRegex(ValueError, "SVG needs positive intrinsic dimensions or a viewBox: unsized.svg"):
                    export.rebuild(root / "rebuilt", export.FONT_DIR)

    def test_jpeg_original_remains_unchanged_and_exports_valid_variants(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets = root / "originals", root / "assets"
            source = originals / "ctf/example.jpg"
            source.parent.mkdir(parents=True)
            Image.new("RGB", (240, 120), "#346891").save(source)
            original_bytes = source.read_bytes()
            manifest = {}
            with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets):
                export.export_logo(source, manifest)
            self.assertEqual(original_bytes, source.read_bytes())
            with Image.open(assets / "ctf/example.jpg") as fallback:
                self.assertEqual("JPEG", fallback.format)
            entry = manifest["ctf/example.jpg"]
            self.assertEqual((240, 120), (entry["width"], entry["height"]))
            for variant in entry["variants"]:
                with Image.open(assets / variant["path"]) as image:
                    self.assertEqual("WEBP", image.format)
                    self.assertEqual(variant["width"], image.width)

    def test_transparent_logo_is_not_cropped_or_upscaled(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets = root / "originals", root / "assets"
            originals.mkdir()
            source = originals / "example.png"
            image = Image.new("RGBA", (64, 32), (0, 0, 0, 0))
            image.putpixel((32, 16), (255, 255, 255, 255))
            image.save(source)
            manifest = {}
            with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets):
                export.export_logo(source, manifest)
            self.assertEqual(1, len(manifest["example.png"]["variants"]))
            with Image.open(assets / manifest["example.png"]["src"]) as result:
                self.assertEqual((64, 32), result.size)
                self.assertEqual(0, result.convert("RGBA").getpixel((0, 0))[3])
                self.assertEqual(255, result.convert("RGBA").getpixel((32, 16))[3])

    def test_timeline_high_density_variants_preserve_source_size_limits(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets = root / "originals", root / "assets"
            cases = [
                ("timeline/large.png", (1200, 800), [96, 192, 384, 768]),
                ("timeline/small.png", (200, 100), [96, 192, 200]),
                ("ctf/large.png", (1200, 800), [96, 192, 384]),
            ]
            for logical, dimensions, widths in cases:
                source = originals / logical
                source.parent.mkdir(parents=True, exist_ok=True)
                image = Image.new("RGBA", dimensions, (0, 0, 0, 0))
                image.paste((255, 0, 0, 255), (10, 10, dimensions[0] - 10, dimensions[1] - 10))
                image.save(source)
                original_bytes = source.read_bytes()
                manifest = {}
                with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets):
                    export.export_logo(source, manifest)
                self.assertEqual(original_bytes, source.read_bytes())
                self.assertEqual(widths, [entry["width"] for entry in manifest[logical]["variants"]])
                with Image.open(assets / manifest[logical]["src"]) as largest:
                    self.assertEqual(widths[-1], largest.width)
                    self.assertEqual(0, largest.convert("RGBA").getpixel((0, 0))[3])
                with Image.open(assets / logical) as fallback:
                    self.assertLessEqual(max(fallback.size), 384)

    def test_source_fingerprint_follows_the_sources_and_ignores_what_is_generated(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets, source, manifest = self.fixture(root)
            content = Path(self.content.name)
            (content / "blog/posts").mkdir(parents=True)
            post = content / "blog/posts/first-post.md"
            post.write_text("---\ntitle: First\n---\nBody\n")
            screenshot = assets / "posts/screenshot.png"
            screenshot.parent.mkdir()
            Image.new("RGB", (40, 40), "red").save(screenshot)
            with patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets), patch.object(export, "MANIFEST", manifest):
                self.publish_fixture(root)
                recorded = export.source_fingerprint()

                # Exports, and an article's text, are not sources.
                Image.new("RGB", (32, 16), "blue").save(assets / "example.png")
                Image.new("RGB", (8, 8), "blue").save(assets / "variants/example-32.webp")
                Image.new("RGB", (8, 8), "blue").save(assets / "social/blog/first-post.png")
                Image.new("RGB", (8, 8), "blue").save(assets / "landing/social-card.png")
                post.write_text("---\ntitle: First\n---\nA rewritten body\n")
                self.assertEqual(recorded, export.source_fingerprint())

                changes = {
                    "a changed original": lambda: Image.new("RGB", (32, 16), "green").save(source),
                    "a changed screenshot": lambda: Image.new("RGB", (40, 40), "green").save(screenshot),
                    "a new screenshot": lambda: Image.new("RGB", (40, 40), "red").save(assets / "posts/second.png"),
                    "a changed avatar": lambda: Image.new("RGB", (128, 128), "navy").save(assets / "landing/profile.webp"),
                    "a retitled article": lambda: post.write_text("---\ntitle: Renamed\n---\nBody\n"),
                    "a new article": lambda: (content / "blog/posts/second-post.md").write_text("---\ntitle: Second\n---\nBody\n"),
                }
                seen = {recorded}
                for label, change in changes.items():
                    change()
                    fingerprint = export.source_fingerprint()
                    self.assertNotIn(fingerprint, seen, label)
                    seen.add(fingerprint)

    def test_export_records_its_sources_and_is_skipped_until_one_changes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            originals, assets, source, manifest = self.fixture(root)
            stamp = root / "sources.sha256"
            patches = [patch.object(export, "ORIGINALS", originals), patch.object(export, "ASSETS", assets),
                       patch.object(export, "MANIFEST", manifest), patch.object(export, "STAMP", stamp)]

            def run(*arguments):
                with patch.object(sys, "argv", ["export.py", *arguments]), contextlib.redirect_stdout(io.StringIO()) as output:
                    export.main()
                return output.getvalue()

            with contextlib.ExitStack() as stack:
                for item in patches:
                    stack.enter_context(item)
                with self.assertRaises(SystemExit) as never_exported:
                    run("--quick-check")
                self.assertIn("Run bin/generate", str(never_exported.exception))

                self.assertIn("Exported", run("--if-changed"))
                self.assertEqual(export.source_fingerprint(), stamp.read_text().strip())
                self.assertIn("current", run("--quick-check"))
                with patch.object(export, "rebuild", side_effect=AssertionError("nothing changed, so nothing is rebuilt")):
                    self.assertIn("current", run("--if-changed"))
                run("--check")

                Image.new("RGB", (32, 16), "blue").save(source)
                with self.assertRaises(SystemExit) as changed:
                    run("--quick-check")
                self.assertNotEqual(0, changed.exception.code)
                self.assertIn("Exported", run("--if-changed"))
                self.assertIn("current", run("--quick-check"))

                # A stale record fails the full check too, even while the exports themselves are right.
                stamp.write_text("0" * 64 + "\n")
                with self.assertRaises(SystemExit):
                    run("--check")


if __name__ == "__main__":
    unittest.main()
