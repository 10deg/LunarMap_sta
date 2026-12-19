"""Build the 500 m Q80 map with a 512 ppd mosaic and 128 ppd cache.
Usage: python bake500.py LUNARMAP_STA_ROOT DEM_TIF PYRAMID_DIR [QUALITY ...]
"""
import argparse,io,sys,struct,zipfile,concurrent.futures,time
from pathlib import Path
from PIL import Image

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('dem', type=Path)
    parser.add_argument('pyramid', type=Path)
    parser.add_argument('qualities', type=int, nargs='*', default=[80])
    parser.add_argument('--reference', type=Path, help='Save raw RGB tiles for quality comparison')
    args = parser.parse_args()
    root = args.root
    if args.reference:
        args.reference.mkdir(parents=True, exist_ok=True)
    if any(q < 0 or q > 100 for q in args.qualities):
        parser.error('AVIF quality must be in 0–100')
    sys.path.insert(0,str(root/'tools'))
    import bake
    bake.setup(args.dem,args.pyramid)
    grid=bake.grid
    bake.grid=lambda z:(64,32,341) if z==5 else grid(z)
    qualities=args.qualities
    def pair(i):
        im=Image.fromarray(bake.render(5,i%64,i//64))
        if args.reference:
            (args.reference / str(i)).write_bytes(im.tobytes())
        blobs=[]
        for q in qualities:
            f=io.BytesIO()
            im.save(f,'AVIF',quality=q,codec='aom',speed=5,max_threads=1,subsampling='4:2:0',range='full')
            blobs.append(f.getvalue())
        return blobs
    start=time.monotonic()
    data=[bytearray(16+8*2049) for q in qualities]
    for buf in data:
        struct.pack_into('<4sIIIQ',buf,0,b'LMN1',64,32,341,len(buf))
    with concurrent.futures.ThreadPoolExecutor(7) as pool:
        for i,tiles in enumerate(pool.map(pair,range(2048)),1):
            for buf,tile in zip(data,tiles):
                buf.extend(tile)
                struct.pack_into('<Q',buf,16+8*i,len(buf))
            if i%128==0: print(i,round(time.monotonic()-start,1),flush=True)
    with zipfile.ZipFile(root/'kernels/SLDEM-base.lmap') as base:
        for q,buf in zip(qualities,data):
            path=Path(f'SLDEM-500m-Q{q}.lmap')
            with zipfile.ZipFile(path,'w') as out:
                for z in range(6):
                    name=f'z{z}.atlas'
                    out.writestr(zipfile.ZipInfo(name),buf if z==5 else base.read(name))
            print(path,len(buf),path.stat().st_size)


if __name__ == '__main__':
    main()
