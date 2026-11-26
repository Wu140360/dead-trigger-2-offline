"""Build the platform package: config.json + game_files/ (same layout as 斗地主.zip)."""
import json
import os
import sys
import zipfile

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(os.path.dirname(ROOT), 'DeadTrigger2Offline', 'game')
CONFIG = os.path.join(os.path.dirname(ROOT), 'config.json')
OUT = os.path.join(os.path.dirname(ROOT), '死亡扳机2.zip')

SKIP = {'serve.py', 'start.bat', 'start.sh', 'README.txt', 'logserver.py'}


def main():
    if not os.path.isdir(SRC):
        sys.exit('game folder not found: ' + SRC)
    count = 0
    with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        z.write(CONFIG, 'config.json')
        for base, dirs, files in os.walk(SRC):
            dirs.sort()
            for name in sorted(files):
                if name in SKIP:
                    continue
                full = os.path.join(base, name)
                rel = os.path.relpath(full, SRC).replace(os.sep, '/')
                z.write(full, 'game_files/' + rel)
                count += 1
                if count % 200 == 0:
                    print('  added', count, 'files', flush=True)
    size = os.path.getsize(OUT) / (1024 * 1024)
    print('done: %s  %.1f MB  %d files' % (OUT, size, count + 1))


if __name__ == '__main__':
    main()
