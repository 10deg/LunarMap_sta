"""Build the portable x64 edition using the CPython embedded distribution.
Use Zig 0.14.1 as the cross compiler. Only the verified seven-level base map is bundled.
"""
import argparse
import hashlib
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
BASE = 'SLDEM-base.lmap'
BASE_HASH = 'cf86e3fdfcead0c7cf443db8dcad8f9a5f932a72fa4c90cfcceae313cea635c3'
KERNELS = (BASE, 'de440s.bsp', 'earth_latest_high_prec.bpc', 'gm_de440.tpc',
           'moon_de440_220930.tf', 'moon_pa_de440_200625.bpc', 'naif0012.tls', 'pck00011.tpc')
WEB = ('index.html', 'map.js', 'map.css', 'moon-ui.css', 'tsukikage-logo.png')


def assets():
    if hashlib.sha256((ROOT/'kernels'/BASE).read_bytes()).hexdigest()!=BASE_HASH:
        raise ValueError('Wrong base map: expected original levels z0 to z6')
    yield from (Path('kernels')/name for name in KERNELS)
    yield from (Path('web')/name for name in WEB)
    yield Path('data/catalog.json.gz')
    for name in ('LICENSE','ACKNOWLEDGEMENTS.md','使用说明.txt'):
        yield Path(name)

DEPS = {
    'python.zip': '76f238f606250c87c6beac75dccd35ee99070a13490555936abb6cb64ecce3d0',
    'numpy-2.2.6-cp313-cp313-win_amd64.whl': 'b0544343a702fa80c95ad5d3d608ea3599dd54d4632df855e4c8d24eb6ecfa1c',
    'spiceypy-8.0.0-cp313-cp313-win_amd64.whl': '8d3e7cb434e3ee557de7a592a7674976efa50ef183fea75195d622ea56e13920',
}
PYTHON_URL='https://www.python.org/ftp/python/3.13.12/python-3.13.12-embed-amd64.zip'


def prepare(cache):
    cache.mkdir(parents=True,exist_ok=True)
    if not (cache/'python.zip').exists():
        urllib.request.urlretrieve(PYTHON_URL,cache/'python.zip')
    if any(not (cache/name).exists() for name in DEPS):
        subprocess.run([sys.executable,'-m','pip','download','--dest',str(cache),'--no-deps',
                        '--only-binary=:all:','--platform','win_amd64','--python-version','3.13',
                        '--abi','cp313','--implementation','cp','numpy==2.2.6','spiceypy==8.0.0'],check=True)
    for name,digest in DEPS.items():
        if hashlib.sha256((cache/name).read_bytes()).hexdigest()!=digest:
            raise ValueError('Wrong dependency checksum: '+name)


def assemble(folder, cache, zig):
    runtime=folder/'_internal'
    runtime.mkdir(parents=True)
    subprocess.run([zig,'cc','-target','x86_64-windows-gnu','-Os','-s','-municode',
                    str(ROOT/'packaging/windows_launcher.c'),'-o',str(folder/'LunarMapStatic.exe')],check=True)
    for name in DEPS:
        with zipfile.ZipFile(cache/name) as z:
            for member in z.infolist():
                parts=Path(member.filename).parts
                if 'tests' in parts or member.filename in ('python.exe','pythonw.exe','python.cat'):
                    continue
                z.extract(member,runtime)
    (runtime/'python313._pth').write_bytes(b'python313.zip\r\n.\r\n..\r\n')
    for name in [*assets(), Path('run.py')]:
        target=folder/name
        target.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(ROOT/name,target)
    guide=(ROOT/'README.md').read_text(encoding='utf-8').split('## 启动')[0]
    shutil.copytree(ROOT/'licenses',folder/'licenses')
    (folder/'README.md').write_text(guide,encoding='utf-8')
    for source in (ROOT/'src').rglob('*.py'):
        target=folder/source.relative_to(ROOT)
        target.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(source,target)
    if {p.name for p in (folder/'kernels').iterdir()}!=set(KERNELS):
        raise ValueError('Unexpected kernels content')
    for p in folder.rglob('*'):
        if p == folder/'kernels'/BASE:
            continue
        if p.suffix.lower() in ('.lmap','.atlas','.tiff','.tif','.img','.dem') or p.is_symlink():
            raise ValueError('Unexpected file: '+str(p))
    for p in (runtime/'python313.dll',runtime/'spiceypy/utils/cspice.dll',folder/'LunarMapStatic.exe'):
        with p.open('rb') as f:
            f.seek(60)
            f.seek(int.from_bytes(f.read(4),'little'))
            if f.read(6)!=b'PE\x00\x00\x64\x86':
                raise ValueError('Expected x64 binary: '+str(p))


def main():
    p=argparse.ArgumentParser()
    p.add_argument('--zig',default='zig')
    p.add_argument('--cache',type=Path)
    p.add_argument('--out',type=Path,default=ROOT/'dist/LunarMapStatic-0.3.2-Windows-x64.zip')
    args=p.parse_args()
    dest=args.out.resolve()
    dest.parent.mkdir(parents=True,exist_ok=True)
    if dest.exists():
        raise SystemExit('Choose a new output filename')
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        root=Path(tmp)
        cache=args.cache.resolve() if args.cache else root/'cache'
        prepare(cache)
        folder=root/'LunarMapStatic'
        assemble(folder,cache,args.zig)
        out=root/'portable.zip'
        with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
            for p in sorted(folder.rglob('*')):
                if p.is_file():
                    z.write(p,p.relative_to(root))
        with zipfile.ZipFile(out) as z:
            if z.testzip():
                raise ValueError('Corrupt ZIP')
        out.rename(dest)
    print(dest, dest.stat().st_size, 'bytes')


if __name__=='__main__':
    main()
