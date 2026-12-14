"""Indexed, read-only AVIF tile packs. Read only the requested byte range."""
from pathlib import Path
import struct
from array import array
import sys
import os
import threading
import weakref

def grid(z):
    if not 0 <= z <= 8:
        raise ValueError('Invalid atlas level')
    rows = 1 << min(z, 7)
    return rows*2, rows, 720 if z == 8 else 256


def identify(header):
    if len(header)!=16 or header[:4]!=b'LMN1':
        raise ValueError('Missing LMN1 header')
    dims = struct.unpack_from('<III', header, 4)
    for z in range(9):
        if dims == grid(z):
            return z
    raise ValueError('Unknown atlas grid')


class TileReader:
    """One read-only descriptor per map. Never map the full file into memory."""
    def __init__(self, path):
        self.file = path.open('rb', buffering=0)
        self.lock = threading.Lock()
        self._close = weakref.finalize(self, self.file.close)

    def read(self, start, length):
        if hasattr(os, 'pread'):
            return os.pread(self.file.fileno(), length, start)
        # Windows has no os.pread. Hold the lock only during the small disk read.
        with self.lock:
            self.file.seek(start)
            return self.file.read(length)


def packed_levels(path):
    """Read the bounded ZIP32 directory and stored LMN1 ranges; never extract."""
    levels = {}
    size = path.stat().st_size
    with path.open('rb') as f:
        if size < 22:
            raise ValueError('Short map')
        f.seek(size - 22)
        magic, disk, start, count, total, length, directory, comment = struct.unpack('<4s4H2IH', f.read(22))
        if (magic != b'PK\x05\x06' or disk or start or count not in (6, 8, 9) or total != count or comment
                or length > 65536 or directory + length != size - 22):
            raise ValueError('Expected six, eight or nine stored levels')
        reader = TileReader(path)
        pos = 0
        entry = directory
        for _ in range(count):
            f.seek(entry)
            central = f.read(46)
            if (len(central) != 46 or central[:4] != b'PK\x01\x02'
                    or struct.unpack_from('<I', central, 42)[0] != pos):
                raise ValueError('Invalid directory')
            name, extra, note = struct.unpack_from('<HHH', central, 28)
            entry += 46 + name + extra + note
            f.seek(pos)
            h = f.read(30)
            if (len(h) != 30 or h[:4] != b'PK\x03\x04' or h[6:10] != bytes(4)
                    or h[14:28] != central[16:30]):
                raise ValueError('Unsupported level encoding')
            stored, raw, _, padding = struct.unpack_from('<IIHH', h, 18)
            base = pos + 30 + name + padding
            pos = base + raw
            if raw != stored or raw < 16 or pos > directory:
                raise ValueError('Invalid level bounds')
            f.seek(base)
            header = f.read(16)
            # The lite package ends at z7. Standalone and legacy levels keep their original grids.
            wide = count == 8 and header == struct.pack('<4sIII', b'LMN1', 256, 128, 304)
            z = 7 if wide else identify(header)
            if z >= count:
                raise ValueError('Missing intermediate level')
            if z in levels:
                raise ValueError('Duplicate map level')
            levels[z] = Level(path, z, base=base, length=raw, reader=reader, wide=wide)
        if pos != directory or entry != size - 22:
            raise ValueError('Invalid directory size')
    return dict(sorted(levels.items()))


class Level:
    def __init__(self, source, z, *, base=0, length=None, reader=None, wide=False):
        self.cols, self.rows, self.px = grid(z)
        if wide and z == 7:
            self.px = 304
        self.path = Path(source)
        self.reader = reader or TileReader(self.path)
        self.base = base
        self.length = self.path.stat().st_size if length is None else length
        self.count = self.cols * self.rows
        n = self.count + 1
        first = 16 + 8*n
        if self.length < first:
            raise ValueError('Short level')
        with self.path.open('rb') as f:
            f.seek(base)
            if f.read(16) != struct.pack('<4sIII', b'LMN1', self.cols, self.rows, self.px):
                raise ValueError(f'Invalid header: {self.path}')
            offsets = array('Q')
            offsets.fromfile(f,n)
            if sys.byteorder != 'little':
                offsets.byteswap()
        if offsets[0] != first or offsets[-1] != self.length:
            raise ValueError('Invalid level bounds')
        previous = first
        for i, relative in enumerate(offsets):
            if i and not 12 <= relative - previous <= 4*1024**2:
                raise ValueError('Invalid tile size')
            previous = relative
            offsets[i] = base + relative
        self.offsets = offsets
        self.tile(0,0)
        self.tile(self.cols-1,self.rows-1)

    def tile(self,x,y):
        if not (0 <= x < self.cols and 0 <= y < self.rows):
            raise IndexError('Tile outside grid')
        i = self.cols*y + x
        start, end = self.offsets[i], self.offsets[i+1]
        data = self.reader.read(start, end-start)
        if len(data) != end-start or data[4:12] != b'ftypavif':
            raise OSError('Damaged AVIF tile')
        return data
