"""Build the downloadable extension, including every local HTML dependency."""
from pathlib import Path
import json
import re
import zipfile

root = Path(__file__).resolve().parent
manifest = json.loads((root / 'manifest.json').read_text(encoding='utf-8-sig'))
files = sorted(p for p in root.iterdir() if p.suffix in {'.js', '.html', '.css', '.json'} and p.is_file())
files += [root / 'README.md', root / ('RELEASE-' + manifest['version'] + '.md')]
names = {p.name for p in files}
for page in (p for p in files if p.suffix == '.html'):
    for ref in re.findall(r'(?:src|href)=["\']([^"\']+)', page.read_text(encoding='utf-8-sig')):
        if ':' not in ref and not ref.startswith('#'):
            assert ref.split('?')[0] in names, f'Missing asset {ref} in {page.name}'
target = root.parents[1] / 'web/static/downloads/socialnet-music-import.zip'
with zipfile.ZipFile(target, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
    for file in files:
        archive.write(file, file.name)
with zipfile.ZipFile(target) as archive:
    assert archive.testzip() is None
    assert 'popup.css' in archive.namelist()
print(f'Packaged {manifest["version"]}: {len(files)} files, including popup.css')
