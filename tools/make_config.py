"""Generate config.json for the platform package (name, cover, category, tags).

Usage:  python tools/make_config.py [cover.png] [out.json]
Writes config.json next to this repository root (or to out.json).
"""
import base64
import io
import json
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_COVER = os.path.join(ROOT, 'promo.png')
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, 'config.json')

NAME = '死亡扳机2'
CATEGORY_ID = 3        # numeric, same shape as 真死神VS火影绊_H5游戏包
TAGS = '射击,僵尸'       # 游戏类型标签
GAME_TYPE = 'H5'       # required by the platform to launch it as a web game


def make_cover(path, size=(720, 405), quality=82):
    im = Image.open(path).convert('RGB')
    w, h = im.size
    target = size[0] / size[1]
    if w / h > target:
        nw = int(h * target)
        im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    else:
        nh = int(w / target)
        im = im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    im = im.resize(size, Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=quality, optimize=True)
    return 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode()


def main():
    cover = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_COVER
    if not os.path.exists(cover):
        sys.exit('cover image not found: ' + cover)
    cfg = {
        'name': NAME,
        'cover_path': make_cover(cover),
        'category_id': CATEGORY_ID,
        'sort_order': 0,
        'is_hidden': 0,
        'is_landscape': 1,
        'tag': TAGS,
        'game_type': GAME_TYPE,
    }
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)
    print('wrote', OUT, os.path.getsize(OUT), 'bytes')


if __name__ == '__main__':
    main()
