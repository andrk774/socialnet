"""Opt-in defect reproduction in a NEW disposable PostgreSQL. Never production.

The Go test passes when the duplicate-upload problem is reproduced. This is not
a release gate. Existing TEST_DATABASE_URL values are deliberately replaced.
"""
import json
import os
import secrets
import subprocess
import time
import uuid
from pathlib import Path

root = Path(__file__).resolve().parent.parent
out = root / 'artifacts' / 'vk-audit-20261205'
out.mkdir(parents=True, exist_ok=True)
docker = ['wsl', '-d', 'Ubuntu', '--', 'docker']
name = 'social-vk-audit-' + uuid.uuid4().hex[:10]
password = secrets.token_hex(24)
report = {'reproduced': False, 'scope': 'synthetic audio, local HTTP API, fresh disposable DB'}
try:
    subprocess.run([*docker, 'run', '-d', '--name', name, '-e', 'POSTGRES_USER=vk_audit',
                    '-e', 'POSTGRES_DB=vk_audit', '-e', 'POSTGRES_PASSWORD=' + password,
                    '-p', '127.0.0.1::5432', 'postgres:17'], check=True, stdout=subprocess.DEVNULL)
    port = subprocess.check_output([*docker, 'port', name, '5432/tcp'], text=True).strip().rsplit(':', 1)[1]
    for _ in range(60):
        if subprocess.run([*docker, 'exec', name, 'pg_isready', '-U', 'vk_audit'],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
            break
        time.sleep(.5)
    env = {**os.environ, 'TEST_DATABASE_URL': f'postgres://vk_audit:{password}@127.0.0.1:{port}/vk_audit?sslmode=disable',
           'PATH': 'C:/dev/local-media/bin;' + os.environ.get('PATH', '')}
    with (out / 'backend-audit.log').open('wb') as log:
        result = subprocess.run(['C:/Program Files/Go/bin/go.exe', 'test', '-tags', 'vk_import_audit',
                                 './internal/httpapi', '-run', '^TestVKImportAuditDuplicateUpload$', '-count=1', '-v'],
                                cwd=root, env=env, stdout=log, stderr=subprocess.STDOUT, timeout=300)
    report['reproduced'] = result.returncode == 0
finally:
    subprocess.run([*docker, 'rm', '-f', '-v', name], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    (out / 'backend-audit-result.json').write_text(json.dumps(report, indent=2), encoding='utf8')
    print(json.dumps(report))
raise SystemExit(0 if report['reproduced'] else 1)
