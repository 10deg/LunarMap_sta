"""Encode each existing LROC overview directly, keeping TIFF registration."""
import io
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

TILE = 512


def encode_tile(image, quality):
    buf = io.BytesIO()
    image.save(buf, 'AVIF', quality=quality, codec='aom', speed=6,
               max_threads=1, subsampling='4:2:0', range='full')
    return buf.getvalue()


def encode_plate(source, side, quality):
    data = bytearray()
    levels = []
    with Image.open(source) as im, ThreadPoolExecutor(max_workers=4) as pool:
        scale = im.tag_v2[33550][0]
        origin = -im.tag_v2[33922][3] / scale
        center = int(im.tag_v2[34736][-2])
        if (center != (0 if side == 'near' else 180) or im.width != 7334
                or abs(scale-473.80235) > .001 or abs(origin-3667) > .001):
            raise ValueError(f'Unexpected 64P georeferencing in {source}')
        size = im.width
        for i in range(im.n_frames):
            im.seek(i)
            w = im.width
            if im.mode != 'L' or im.height != w or w != size >> i:
                raise ValueError(f'Unexpected overview {i} in {source}')
            offsets = [len(data)]
            im.load()
            # Crop serially from the active TIFF frame. Only independent tiles
            # go to the encoders, one row at a time.
            for y in range(0, w, TILE):
                row = [pool.submit(encode_tile, im.crop((x, y, min(x+TILE, w), min(y+TILE, w))), quality)
                       for x in range(0, w, TILE)]
                for tile in row:
                    data.extend(tile.result())
                    offsets.append(len(data))
            levels.append(dict(w=w, tile=TILE, tiled=True, offsets=offsets))
    print(side, len(data), 'bytes', flush=True)
    return data, dict(size=size, center=center, scale=scale, origin=origin,
                      levels=levels, code='064P', avif=True)
