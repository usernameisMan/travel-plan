# Self-hosted font files

`lxgw-wenkai-gb-screen-home.woff2` is LXGW WenKai GB Screen v1.530
(https://github.com/lxgw/LxgwWenKai-Screen, SIL Open Font License 1.1, see `OFL.txt`).
The license allows subsetted WOFF2 files for web delivery.

The homepage uses it for hand-written notes. The full font is 26 MB, so this file keeps only the
characters found in the homepage source (about 430 glyphs, about 105 KB). If you add new characters
to that copy, cut the file again; until then, the missing characters fall back to the system Kaiti
face.

```bash
# Download LXGWWenKaiGBScreen.ttf from the v1.530 release first; fontTools and brotli are needed
python3 - <<'PY'
import glob
chars = set()
for f in glob.glob("src/components/home/*.tsx") + ["src/app/page.tsx"]:
    chars |= {c for c in open(f, encoding="utf-8").read() if ord(c) > 127}
chars |= {chr(c) for c in range(0x20, 0x7F)}
chars |= set("，。、；：？！「」『』（）《》—…·“”‘’￥¥–")
open("/tmp/wenkai-chars.txt", "w", encoding="utf-8").write("".join(sorted(chars)))
PY
python3 -m fontTools.subset LXGWWenKaiGBScreen.ttf --text-file=/tmp/wenkai-chars.txt \
  --flavor=woff2 --layout-features='*' --no-hinting --desubroutinize \
  --name-IDs='*' --name-languages='*' \
  --output-file=src/app/fonts/lxgw-wenkai-gb-screen-home.woff2
```

Run it from `apps/web`.
