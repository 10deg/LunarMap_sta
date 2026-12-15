"""Read-only external basemaps. No image paths from the HTTP client."""
import hashlib
import math
import os
from pathlib import Path
import struct
import threading

import numpy as np

from atlas import Level, identify, packed_levels

# The 2011 LROC download has Photoshop metadata and no GeoTIFF tie point.
# Fingerprint its header, not the 576 MB raster, on each scan.
OLD_HEADER = '17b79d295b678fe15d5a097463402ddc598fc2b3c33fdd86714445cdcec3305a'
SLOTS = threading.BoundedSemaphore(4)


def check(ok):
    if not ok:
        raise ValueError('Unsupported or damaged basemap')


def read(f, offset, length):
    f.seek(offset)
    data = f.read(length)
    check(len(data) == length)
    return data


def directory(f, pos, order):
    def unpack(fmt, ptr):
        return struct.unpack(order + fmt, read(f, ptr, struct.calcsize(order + fmt)))

    n, = unpack('H', pos)
    check(4 <= n <= 256)
    tags = {}
    for i in range(n):
        addr = pos + 2 + i * 12
        key, kind, count, ptr = unpack('HHII', addr)
        if key not in (256,257,258,259,262,273,274,277,278,279,284,322,323,324,325,
                       339,33550,33922,34735,34736):
            continue
        check(kind in (3,4,12) and 0 < count <= 65536 and key not in tags)
        fmt = str(count) + {3:'H', 4:'I', 12:'d'}[kind]
        tags[key] = unpack(fmt, addr+8 if struct.calcsize(order+fmt) <= 4 else ptr)
    return tags, unpack('I', pos+2+n*12)[0]


# Orthographic WAC products in the NASA PDS WAC_ROI archive. Both
# hemispheres share these raster dimensions and uncompressed file sizes.
WAC_PRODUCTS = [
    dict(code=code, size=size, scale=100 if code == '100M' else math.radians(1)*1737400/int(code[:3]),
         pyramid=pyramid, plain=plain)
    for code, size, pyramid, plain in (
        ('100M', 34748, 1617959634, 1207702296),
        ('256P', 29336, 1162755888, 860836392),
        ('128P', 14668, 295935822, 215268376),
        ('064P', 7334, 75445140, 53847036),
        ('032P', 3667, 20321970, 13462369),
        ('016P', 1834, 5573904, 3368036),
        ('008P', 917, 1378422, 842617),
        ('004P', 459, 329052, 211705),
    )
]


def validate_projection(tags, width=34748):
    product = next((p for p in WAC_PRODUCTS if p['size'] == width), None)
    check(product is not None)
    scale, tie = tags[33550], tags[33922]
    # The PYR origin is rounded to millimetres. Odd-size products are
    # centred on a pixel boundary, not exactly halfway across the file.
    expected = product['scale']
    origin = math.ceil(width/2)*expected
    check(len(scale) >= 2 and all(abs(v-expected) < 1e-5 for v in scale[:2]))
    check(tie[:3] == (0,0,0) and abs(tie[3]+origin) < .002 and abs(tie[4]-origin) < .002)
    geo, values = tags[34735], tags[34736]
    # The official single-resolution file pads the GeoKey directory with
    # four zero SHORTs. Only parse the entries declared in its header.
    check(len(geo) >= 4 and geo[0]==1)
    end = 4 + geo[3]*4
    check(end <= len(geo) and not any(geo[end:]))
    keys = {}
    for i in range(4,end,4):
        key, table, n, idx = geo[i:i+4]
        if key in (2057,2058,3075,3088,3089,3080,3081,3082,3083):
            check(key not in keys and n == 1 and table in (0,34736))
            keys[key] = values[idx] if table else idx
    check(keys[3075] == 21 and keys[3088] in (0,180) and keys[3089] == 0)
    check(all(not keys.get(k) for k in (3080,3081,3082,3083)))
    check(keys[2057] == keys[2058] == 1737400)
    return dict(center=int(keys[3088]), code=product['code'], scale=scale[0],
                origin=-tie[3]/scale[0])


class Plate:
    def __init__(self, path):
        self.path = path
        self.layers = {}
        with path.open('rb') as f:
            stat = os.fstat(f.fileno())
            self.signature = stat.st_size, stat.st_mtime_ns
            # Stable across renames. This is a selection key, not a full checksum.
            digest = hashlib.sha256(struct.pack('<Q',stat.st_size))
            for offset in (0,stat.st_size//2,max(0,stat.st_size-4096)):
                digest.update(read(f,offset,min(4096,stat.st_size-offset)))
            self.id = digest.hexdigest()[:24]
            order = {b'II':'<', b'MM':'>'}[read(f,0,2)]
            magic, pos = struct.unpack(order+'HI', read(f,2,6))
            check(magic == 42 and pos)
            prev = None
            while pos:
                check(len(self.layers) < 12)
                t, pos = directory(f,pos,order)
                w = t[256][0]
                check(t[257] == (w,) and t[258] == (8,) and t[262] == (1,))
                check(all(t.get(key,(1,)) == (1,) for key in (259,274,277,284,339)))
                if prev is None:
                    self.size = w
                    self.tiled = 324 in t
                    if w == 24000:
                        self.geo = dict(center=0, code="2011", scale=3474800/w, origin=w/2)
                        check(stat.st_size == 576024944 and
                              hashlib.sha256(read(f,0,24898)).hexdigest() == OLD_HEADER)
                    else:
                        self.geo = validate_projection(t, w)
                else:
                    check(w == prev//2 and w > 0 and self.tiled)
                prev = w
                if self.tiled:
                    tile = t[322][0]
                    check(64 <= tile <= 512 and t[323] == (tile,))
                    offsets = t[324]
                    check(len(offsets) == len(t[325]) == ((w+tile-1)//tile)**2)
                    check(all(0 < off <= stat.st_size-tile*tile and n == tile*tile
                              for off,n in zip(offsets,t[325])))
                    self.layers[w] = (tile,offsets,1)
                else:
                    rows = min(t.get(278,(w,))[0],w)
                    check(not pos and rows and len(t[273]) == len(t[279]) == (w+rows-1)//rows)
                    self.start = t[273][0]
                    check(0 < self.start <= stat.st_size-w*w)
                    for i, (off,count) in enumerate(zip(t[273],t[279])):
                        check(off == self.start+i*rows*w and count == min(rows,w-i*rows)*w)
                    step = 1
                    while True:
                        width = (w+step-1)//step
                        self.layers[width] = (256,None,step)
                        if width <= 256:
                            break
                        step *= 2
            check(min(self.layers) <= 2048)

    def info(self):
        return dict(id=self.id, name=self.path.name, size=self.size, tiled=self.tiled, **self.geo,
                    levels=[dict(w=w,tile=t) for w,(t,_,_) in self.layers.items()])

    def tile(self, w, x, y):
        tile, table, step = self.layers[w]
        left, top = x*tile, y*tile
        check(0 <= left < w and 0 <= top < w)
        width, height = min(tile,w-left), min(tile,w-top)
        with SLOTS, self.path.open('rb') as f:
            st = os.fstat(f.fileno())
            check((st.st_size,st.st_mtime_ns) == self.signature)
            if table:
                off = table[y*((w+tile-1)//tile)+x]
                raw = read(f,off,tile*tile)
                if width == height == tile:
                    return raw
                return np.frombuffer(raw,np.uint8).reshape(tile,tile)[:height,:width].tobytes()
            # Original contiguous TIFF strips. Map a bounded row band at a
            # time. Average source cells before decimation to avoid aliasing.
            size = self.size
            result = np.empty((height,width),np.uint8)
            rows = max(1,128//step)
            for first in range(0,height,rows):
                start = (top+first)*step
                h = min(rows,height-first)
                n = min(size-start,h*step)
                stripe = np.memmap(f,dtype=np.uint8,mode='r',offset=self.start+start*size,
                                   shape=(n,size))
                area = stripe[:,left*step:(left+width)*step]
                if step == 1:
                    result[first:first+h] = area
                else:
                    if area.shape != (h*step,width*step):
                        area = np.pad(area,((0,h*step-n),(0,width*step-area.shape[1])),mode='edge')
                    blocks = area.reshape(h,step,width,step)
                    result[first:first+h] = (blocks.sum((1,3),dtype=np.uint32)+step*step//2)//(step*step)
                    del blocks
                del area, stripe
            return result.tobytes()


class Basemaps:
    """Replace this snapshot as a unit on a user-initiated rescan."""
    def __init__(self, directory):
        root = Path(directory)
        self.levels, self.plates, self.issues = {}, {}, []
        grids, conflicts = {}, set()
        for p in sorted(root.iterdir()):
            if p.is_symlink() or not p.is_file() or p.name.startswith('.') or p.suffix.lower() in ('.part','.crdownload','.download','.tmp'):
                continue
            try:
                with p.open('rb') as stream:
                    header = stream.read(16)
                if header[:4] == b'LMN1':
                    z = identify(header)
                    level = Level(p,z)
                    if z in grids:
                        if not grids[z].path.samefile(p):
                            conflicts.add(z)
                    else:
                        grids[z] = level
                elif header[:4] == b'PK\x03\x04':
                    candidate = packed_levels(p)
                    if not self.levels or (len(candidate), candidate[max(candidate)].px) > (len(self.levels), self.levels[max(self.levels)].px):
                        self.levels = candidate
                elif header[:4] in (b'II*\x00', b'MM\x00*'):
                    plate = Plate(p)
                    self.plates.setdefault(plate.id,plate)
                elif p.suffix.lower() in ('.lmap','.atlas','.tif','.tiff'):
                    self.issues.append(p.name+' 文件头无效')
            except (OSError,EOFError,ValueError,IndexError,KeyError,struct.error,OverflowError):
                self.issues.append(p.name+' 无效或版本不受支持')
        # All six overview levels must be present. Each higher level is independent.
        # Packaged tiles take precedence over loose duplicates.
        gaps = conflicts.difference(self.levels)
        if gaps:
            self.issues.append('全月图重复层 '+', '.join(f'z{z}' for z in sorted(gaps)))
        for z, level in sorted(grids.items()):
            if z not in conflicts:
                self.levels.setdefault(z, level)
        if self.levels:
            missing = [f'z{z}' for z in range(6) if z not in self.levels]
            if missing:
                self.issues.append('全月图缺少基础层 '+', '.join(missing))
                self.levels.clear()

    def info(self):
        ordered = sorted(self.plates.values(),key=lambda p:(p.geo["center"],-p.size,not p.tiled,p.path.name))
        result = dict(levels=list(self.levels),plates=[p.info() for p in ordered],issues=self.issues)
        if self.levels:
            top = self.levels[max(self.levels)]
            result['widths'] = {z: l.cols*l.px for z,l in self.levels.items()}
            result['size'] = [top.cols * top.px, top.rows * top.px]
        return result
