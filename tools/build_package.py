#!/usr/bin/env python3
"""把打完补丁的游戏目录打成平台包（config.json + game_files/）。

用法:
    python tools/build_package.py <game-dir> <config.json> <输出.zip>

<game-dir> 是解压后的 .../DeadTrigger2Offline/game（补丁已经覆盖进去）。
"""
import json
import os
import sys
import zipfile

SKIP = {'serve.py', 'start.bat', 'start.sh', 'README.txt', 'logserver.py'}


def build(src, config, out):
    if not os.path.isdir(src):
        sys.exit('game folder not found: ' + src)
    if not os.path.isfile(config):
        sys.exit('config.json not found: ' + config)
    count = 0
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        z.write(config, 'config.json')
        for base, dirs, files in os.walk(src):
            dirs.sort()
            for name in sorted(files):
                if name in SKIP:
                    continue
                full = os.path.join(base, name)
                rel = os.path.relpath(full, src).replace(os.sep, '/')
                z.write(full, 'game_files/' + rel)
                count += 1
                if count % 500 == 0:
                    print('  added', count, 'files', flush=True)
    print('done: %s  %.1f MB  %d files' % (out, os.path.getsize(out) / (1024 * 1024), count + 1))


def main():
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    build(sys.argv[1], sys.argv[2], sys.argv[3])


if __name__ == '__main__':
    main()
