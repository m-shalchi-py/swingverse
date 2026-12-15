"""Select only Carla and Nathan from the two Renderpeople FBX bundles.
The original archives stay in out/, and are never committed to the repository.
"""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import io, sys

source = Path(sys.argv[1]); output = Path(sys.argv[2]); output.mkdir(parents=True, exist_ok=True)
targets = [('rp_carla_rigged_001', 'zup_a.fbx'), ('rp_nathan_animated_003_walking', 'walking.fbx')]

for prefix, suffix in targets:
    candidates = []
    seen_names = []
    def inspect(z):
        for item in z.infolist():
            name = item.filename.replace('\\', '/').split('/')[-1]
            if 'nathan' in name.lower() and name.lower().endswith(('.fbx', '.jpg', '.zip')): seen_names.append(name)
            if name.lower().startswith(prefix) and name.lower().endswith('.zip'):
                with ZipFile(io.BytesIO(z.read(item))) as inner: inspect(inner)
            elif name.lower().startswith(prefix.removesuffix('_walking')) and name.lower().endswith((suffix, '_dif.jpg', '_norm.jpg')):
                candidates.append((name, z.read(item)))
    for file in source.glob('*.zip'):
        with ZipFile(file) as z: inspect(z)
    for ending in (suffix, '_dif.jpg', '_norm.jpg'):
        if not any(name.lower().endswith(ending) for name, _ in candidates):
            print('Possible files:', ', '.join(seen_names[:35]), flush=True)
            raise SystemExit(f'Missing {prefix} {ending}; inspect the downloaded bundle.')
    dest = output / (prefix + '_FBX.zip')
    with ZipFile(dest, 'w', ZIP_DEFLATED) as z:
        seen = set()
        for name, data in candidates:
            if name not in seen: z.writestr(name, data); seen.add(name)
    print(dest, len(candidates), 'files')
