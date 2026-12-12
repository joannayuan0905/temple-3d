#!/usr/bin/env python3
"""Subset 全字庫正楷體 (TW-Kai) into the small woff2 the site ships.

The glyph set is every CJK / full-width character found in the files that draw with the
楷書 face — the 匾額 texts, the 六十甲子籤 data, the 求籤 UI and the canvas texts listed in
src/kai.ts — plus the 桌裙 (合境平安) and 燈籠 (平安・清淨・靜心) characters, ASCII and the usual
full-width punctuation, so nothing ever falls back to another font mid-line.

Usage (font from https://www.cns11643.gov.tw/opendata/Fonts_Kai.zip):
    python3 tools/make_kai_subset.py /path/to/TW-Kai-98_1.ttf

Writes public/fonts/tw-kai-temple.woff2. Needs fontTools + brotli (pip install fonttools brotli).
License: 政府資料開放授權條款第 1 版 / SIL OFL 1.1 (dual) — see public/fonts/LICENSE-TW-Kai.txt.
"""
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = [
    'src/fortunes.ts',
    'src/fortune.ts',
    'src/scene/plaque.ts',
    'src/scene/offerings.ts',
    'index.html',
    'src/kai.ts',
]
# canvas textures painted with the face whose text lives in code that is otherwise not scanned
# (textures.ts tableSkirt default, materials.ts LANTERN_TEXTS)
CANVAS_TEXT = '合境平安' + '平安清淨靜心'
OUT = ROOT / 'public/fonts/tw-kai-temple.woff2'
EXTRA = '0123456789０１２３４５６７８９，。、：；！？「」『』（）〔〕《》〈〉·．…—－～　'

CJK = re.compile(r'[　-〿㐀-䶿一-鿿豈-﫿＀-￯]')


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    src = Path(sys.argv[1])
    chars = set(EXTRA) | set(CANVAS_TEXT)
    for rel in SOURCES:
        chars.update(CJK.findall((ROOT / rel).read_text(encoding='utf-8')))
    chars.update(chr(c) for c in range(0x20, 0x7f))
    text = ''.join(sorted(chars))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile('w', suffix='.txt', encoding='utf-8', delete=False) as f:
        f.write(text)
        text_file = f.name
    subprocess.run([
        'pyftsubset', str(src),
        f'--text-file={text_file}',
        f'--output-file={OUT}',
        '--flavor=woff2',
        '--layout-features=*',
        '--no-hinting',
        '--desubroutinize',
        '--name-IDs=0,1,2,3,4,5,6',
        '--name-legacy',
        '--name-languages=*',
    ], check=True)
    Path(text_file).unlink()
    print(f'{len(text)} glyph chars -> {OUT.relative_to(ROOT)} ({OUT.stat().st_size / 1024:.0f} KB)')


if __name__ == '__main__':
    main()
