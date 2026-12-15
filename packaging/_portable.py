"""Windows embedded runtime: import Python from app.zip, native modules from disk."""
import importlib.machinery
import os
from pathlib import Path
import sys

# Keep these handles alive until process exit. Neither wheel can find its DLLs
# relative to __file__ when its Python code lives inside the archive.
runtime = Path(__loader__.archive).resolve().parent
spice = runtime / 'spiceypy' / 'utils'
_dll_dirs = [os.add_dll_directory(str(d)) for d in (runtime / 'numpy.libs', spice)]
os.environ['CSPICE_SHARED_LIB'] = str(spice / 'cspice.dll')


class NativeExtensions:
    """Resolve only CPython extension modules belonging to the two bundled wheels."""
    @staticmethod
    def find_spec(fullname, path=None, target=None):
        if not fullname.startswith(('numpy.', 'spiceypy.')):
            return None
        parent = runtime.joinpath(*fullname.split('.')[:-1])
        spec = importlib.machinery.PathFinder.find_spec(fullname, [str(parent)])
        if spec is not None and isinstance(spec.loader, importlib.machinery.ExtensionFileLoader):
            return spec
        return None


sys.meta_path.append(NativeExtensions)
