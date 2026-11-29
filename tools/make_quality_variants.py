#!/usr/bin/env python3
"""Generate one `globalgamemanagers` per quality level.

The build ships four Madfinger quality levels (MFLow / MFMedium / MFHigh / MFUltraHigh) but
bakes `m_CurrentQuality = 0`, so the game always runs the lowest one. Unity reads that field
once at boot, so the only way to change quality is to hand it a patched file.

Usage:
    python tools/make_quality_variants.py <game-dir>

Writes <game-dir>/data/files/quality/q0.bin .. q3.bin (same size as the original).
"""
import os
import re
import struct
import sys

LEVELS = 4


def find_quality_offset(raw):
    """m_CurrentQuality sits 4 bytes before <count=4><len=5>"MFLow" (little-endian body)."""
    needle = struct.pack('<I', LEVELS) + struct.pack('<I', 5) + b'MFLow'
    idx = raw.find(needle)
    if idx < 0:
        raise SystemExit('quality block not found (unexpected build)')
    return idx - 4


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    game = sys.argv[1]
    src = os.path.join(game, 'data', 'files', 'globalgamemanagers')
    raw = open(src, 'rb').read()
    off = find_quality_offset(raw)
    current = struct.unpack('<i', raw[off:off + 4])[0]

    # 名称只用于日志；顺序固定来自构建（见 README）
    names = ['MFLow', 'MFMedium', 'MFHigh', 'MFUltraHigh']
    print('quality block at 0x%x, current=%d, levels=%s' % (off, current, names))

    out = os.path.join(game, 'data', 'files', 'quality')
    os.makedirs(out, exist_ok=True)
    for i in range(LEVELS):
        buf = bytearray(raw)
        struct.pack_into('<i', buf, off, i)
        with open(os.path.join(out, 'q%d.bin' % i), 'wb') as f:
            f.write(buf)
        print('wrote q%d.bin (%s)' % (i, names[i]))


if __name__ == '__main__':
    main()
