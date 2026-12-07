"""Run authorization tests only against a new disposable database, never production."""
import json, os, secrets, subprocess, time, uuid
from pathlib import Path

root=Path(__file__).resolve().parent.parent
out=root/'artifacts'/'trust-20261205';out.mkdir(parents=True,exist_ok=True)
docker=['wsl','-d','Ubuntu','--','docker'];name='social-trust-test-'+uuid.uuid4().hex[:10];password=secrets.token_hex(24)
report={'ok':False}
try:
 subprocess.run([*docker,'run','-d','--name',name,'-e','POSTGRES_USER=trust_test','-e','POSTGRES_DB=trust_test','-e','POSTGRES_PASSWORD='+password,'-p','127.0.0.1::5432','postgres:17'],check=True,stdout=subprocess.DEVNULL)
 port=subprocess.check_output([*docker,'port',name,'5432/tcp'],text=True).strip().rsplit(':',1)[1]
 for _ in range(60):
  if subprocess.run([*docker,'exec',name,'pg_isready','-U','trust_test'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0:break
  time.sleep(.5)
 env={**os.environ,'TEST_DATABASE_URL':f'postgres://trust_test:{password}@127.0.0.1:{port}/trust_test?sslmode=disable'}
 with (out/'backend-tests.log').open('wb') as log:
  r=subprocess.run(['C:/Program Files/Go/bin/go.exe','test','./internal/httpapi','-run','^TestAccountLabelsTrustedMetadata$','-count=1','-v'],cwd=root,env=env,stdout=log,stderr=subprocess.STDOUT,timeout=300)
 report['ok']=r.returncode==0
finally:
 subprocess.run([*docker,'rm','-f','-v',name],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 (out/'backend-result.json').write_text(json.dumps(report))
 print(json.dumps(report))
raise SystemExit(0 if report['ok'] else 1)
