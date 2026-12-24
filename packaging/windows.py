"""Build the portable x64 edition using the CPython embedded distribution.
Use Zig 0.14.1 as the cross compiler. Only the verified six-level base map is bundled.
"""
import argparse
import os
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
BASE_HASH = '1a82d924d9e2c9a78bcfac01af9b17b8e53c68199d01c11e920b932db77c196b'
KERNELS = (BASE, 'de440s.bsp', 'earth_latest_high_prec.bpc', 'gm_de440.tpc',
           'moon_de440_220930.tf', 'moon_pa_de440_200625.bpc', 'naif0012.tls', 'pck00011.tpc')
WEB = ('index.html', 'map.js', 'touch.js', 'map.css', 'moon-ui.css', 'tsukikage-logo.png')


def assets():
    if hashlib.sha256((ROOT/'kernels'/BASE).read_bytes()).hexdigest()!=BASE_HASH:
        raise ValueError('Wrong base map: expected levels z0 to z5 at Q80')
    yield from (Path('kernels')/name for name in KERNELS)
    yield from (Path('web')/name for name in WEB)
    yield Path('data/catalog.json.gz')
    yield Path('data/crater_labels_v5_1.bin')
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
    resource='map.rc'
    if os.environ.get('RESINATOR'):
        resource=str(folder.parent.resolve()/'map.obj')
        subprocess.run([os.environ['RESINATOR'],'/:no-preprocess','map.rc',resource],cwd=ROOT/'packaging',check=True)
    subprocess.run([zig,'cc','-target','x86_64-windows-gnu','-Os','-s','-municode',
                    'windows_launcher.c',resource,'-o',str(folder.resolve()/'LunarMapStatic.exe')],
                   cwd=ROOT/'packaging',check=True)
    # app.zip is directly readable by zipimport and zipfile. Windows loads
    # DLLs and native extensions from real paths, so keep them outside.
    with zipfile.ZipFile(runtime/'app.zip','w',zipfile.ZIP_DEFLATED,compresslevel=6) as app:
        app.write(ROOT/'run.py','run.py')
        app.write(ROOT/'packaging/_portable.py','_portable.py')
        for source in sorted((ROOT/'src').rglob('*.py')):
            app.write(source,source.relative_to(ROOT/'src'))
        for name in DEPS:
            with zipfile.ZipFile(cache/name) as z:
                for member in z.infolist():
                    path=Path(member.filename)
                    if member.is_dir() or 'tests' in path.parts:
                        continue
                    if name=='python.zip':
                        if path.name not in ('python.exe','pythonw.exe','python.cat','python313._pth'):
                            z.extract(member,runtime)
                    elif path.suffix.lower() in ('.pyd','.dll'):
                        if not path.name.split('.')[0].endswith('_tests'):
                            z.extract(member,runtime)
                    elif (path.suffix=='.py' and path.name!='conftest.py'
                          or path.parts[0].endswith('.dist-info')
                          or path.name.upper().startswith('LICENSE')):
                        app.writestr(member.filename,z.read(member))
        for name in assets():
            if name.parts[0]=='web':
                app.write(ROOT/name,name)
            elif name.parts[0]=='data':
                app.write(ROOT/name,name,compress_type=zipfile.ZIP_STORED)
            else:
                target=folder/name
                target.parent.mkdir(parents=True,exist_ok=True)
                shutil.copyfile(ROOT/name,target)
    (runtime/'python313._pth').write_bytes(b'python313.zip\r\napp.zip\r\n.\r\n')
    guide=(ROOT/'README.md').read_text(encoding='utf-8').partition('## 启动源码版')[0]
    shutil.copytree(ROOT/'licenses',folder/'licenses')
    (folder/'README.md').write_text(guide,encoding='utf-8')
    with zipfile.ZipFile(runtime/'app.zip') as app:
        if app.testzip() or any(n.lower().endswith(('.dll','.pyd','.atlas','.lmap','.tif','.tiff'))
                                for n in app.namelist()):
            raise ValueError('Unexpected or damaged app.zip member')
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
    p.add_argument('--out',type=Path,default=ROOT/'dist/LunarMapStatic-0.4.7-Windows-x64.zip')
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
