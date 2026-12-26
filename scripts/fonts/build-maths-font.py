#!/usr/bin/env python3
"""
Rebuild the maths font the site serves: public/fonts/stix-two-math-subset.woff2.

Run it after adding a character to src/components/read/equation-characters.txt. The test
src/components/read/Equation.test.ts fails when an equation needs one, or when this was not run. The test
checks characters, not layout: after a rebuild, compare screenshots of every equation on /methodology with
the font served before. It is not part of the app's build. It needs Python with fontTools and Brotli:

    python3 -m venv /tmp/fontenv
    /tmp/fontenv/bin/pip install fonttools==4.69.1 brotli==1.2.1
    /tmp/fontenv/bin/python scripts/fonts/build-maths-font.py

Source: STIXTwoMath-Regular.woff2 beside this script, the unmodified file from the STIX Fonts project.
    Project   https://github.com/stipub/stixfonts (SIL Open Font License 1.1)
    Version   2.13 b171, tag v2.13b171, fonts/static_otf_woff2/STIXTwoMath-Regular.woff2
    SHA-256   094191335def3f0452c81ec0713cfc2f29bb6af8cecbf79b60881fbf2db97562
"""

import hashlib
from pathlib import Path

from fontTools import subset

ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path(__file__).with_name("STIXTwoMath-Regular.woff2")
SHA256 = "094191335def3f0452c81ec0713cfc2f29bb6af8cecbf79b60881fbf2db97562"
CHARACTERS = ROOT / "src/components/read/equation-characters.txt"
OUTPUT = ROOT / "public/fonts/stix-two-math-subset.woff2"


def listed_characters():
    text = "\n".join(line.split("#")[0] for line in CHARACTERS.read_text(encoding="utf-8").splitlines())
    return subset.parse_unicodes(text)


def subset_options():
    options = subset.Options()
    options.flavor = "woff2"
    # Browsers apply these to maths on their own: script-size forms, dotless i and j under an accent, and
    # flat accents over capitals. fontTools' defaults add kerning and glyph composition.
    options.layout_features += ["ssty", "dtls", "flac"]
    # Same outlines and hints, a few KB smaller once compressed.
    options.desubroutinize = True
    # Only the listed characters: no mirror images for right-to-left text, and an error if the font lacks one.
    options.bidi_closure = False
    options.ignore_missing_unicodes = False
    return options


def full_font():
    return subset.load_font(SOURCE, subset_options(), lazy=False)


def build(characters, glyphs):
    """Subset the full font to these characters and glyphs, and everything the kept features reach from them."""
    font = full_font()
    subsetter = subset.Subsetter(subset_options())
    subsetter.populate(unicodes=characters, glyphs=glyphs)
    subsetter.subset(font)

    # GPOS names the `math` script with no features, so that maths is never kerned. fontTools drops a script
    # without features, and a browser that shapes maths as `math` would then use the default script's kerning.
    scripts = font["GPOS"].table.ScriptList
    if "math" not in [record.ScriptTag for record in scripts.ScriptRecord]:
        scripts.ScriptRecord += [r for r in full_font()["GPOS"].table.ScriptList.ScriptRecord if r.ScriptTag == "math"]
        scripts.ScriptRecord.sort(key=lambda record: record.ScriptTag)
        scripts.ScriptCount = len(scripts.ScriptRecord)
    return font


def math_data(font, glyph_names):
    """What the MATH table says about each of these glyphs, as comparable text."""
    table = font["MATH"].table
    info, variants = table.MathGlyphInfo, table.MathVariants
    pairs = [
        (info.MathItalicsCorrectionInfo.Coverage, info.MathItalicsCorrectionInfo.ItalicsCorrection),
        (info.MathTopAccentAttachment.TopAccentCoverage, info.MathTopAccentAttachment.TopAccentAttachment),
        (info.MathKernInfo.MathKernCoverage, info.MathKernInfo.MathKernInfoRecords),
        (variants.VertGlyphCoverage, variants.VertGlyphConstruction),
        (variants.HorizGlyphCoverage, variants.HorizGlyphConstruction),
    ]

    def plain(value):
        if isinstance(value, list):
            return [plain(item) for item in value]
        return {key: plain(item) for key, item in vars(value).items()} if hasattr(value, "__dict__") else value

    data = {"constants": plain(table.MathConstants), "overlap": variants.MinConnectorOverlap}
    data["extended"] = sorted(set(info.ExtendedShapeCoverage.glyphs) & glyph_names)
    for kind, (coverage, records) in enumerate(pairs):
        for glyph, record in zip(coverage.glyphs, records):
            if glyph in glyph_names:
                data[kind, glyph] = plain(record)
    return data


def main():
    if hashlib.sha256(SOURCE.read_bytes()).hexdigest() != SHA256:
        raise SystemExit(f"{SOURCE.name} is not the file this script records. Update its version and SHA-256 here.")
    characters = listed_characters()

    # fontTools trims the MATH table before it adds the glyphs that layout features reach, so one pass drops
    # the accent positions and italic corrections of the script-size forms. Naming those glyphs in a second
    # pass keeps them.
    glyphs = set(build(characters, []).getGlyphOrder())
    font = build(characters, glyphs)
    kept = set(font.getGlyphOrder())
    if kept != glyphs or math_data(font, kept) != math_data(full_font(), kept):
        raise SystemExit("The subset's MATH table differs from the full font's for the glyphs it keeps. Nothing written.")

    subset.save_font(font, OUTPUT, subset_options())
    print(f"{OUTPUT.relative_to(ROOT)}: {len(characters)} characters, {len(kept)} glyphs, {OUTPUT.stat().st_size} bytes")


if __name__ == "__main__":
    main()
