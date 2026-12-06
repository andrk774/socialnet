"""Prepare an explicit, immutable APK and channel manifest for the web deployment.

Run after assembleDebug or a properly signed assembleRelease. No signing keys are copied.
Version arguments must match the APK; the client independently verifies its package and signature.
"""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
from urllib.parse import urlparse

p = argparse.ArgumentParser()
p.add_argument('--apk', type=Path, required=True)
p.add_argument('--channel', choices=['debug', 'release'], required=True)
p.add_argument('--version-code', type=int, required=True)
p.add_argument('--version-name', required=True)
p.add_argument('--origin', default='https://social.mangoecosystem.ru')
p.add_argument('--notes', default='')
a = p.parse_args()
origin = urlparse(a.origin)
assert origin.scheme == 'https' and origin.hostname and not origin.username and origin.path in ['', '/'] and not origin.query and not origin.fragment
assert a.version_code > 0 and 0 < a.apk.stat().st_size <= 250 * 1024 * 1024
digest = hashlib.file_digest(a.apk.open('rb'), 'sha256').hexdigest()
out = Path(__file__).resolve().parent.parent / 'web/static/downloads/android'
out.mkdir(parents=True, exist_ok=True)
name = f'socialnet-{a.channel}-{a.version_code}-{digest[:16]}.apk'
shutil.copyfile(a.apk, out / name)
manifest = dict(packageName='com.socialnet.mobile', versionCode=a.version_code, versionName=a.version_name,
                minSdk=26, size=a.apk.stat().st_size, sha256=digest,
                url=a.origin.rstrip('/') + '/static/downloads/android/' + name, notes=a.notes)
temporary = out / (a.channel + '.json.tmp')
temporary.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
temporary.replace(out / (a.channel + '.json'))
print(name)
