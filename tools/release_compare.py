"""Compare two local Android builds and exercise two trusted SocialNet web trees."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from release_review import review_pairs, write_review

ROOT = Path(__file__).resolve().parents[1]
CHECKS = {
    'Плеер': ['Закрыть плеер', 'Анимация плеера', 'Остановить и закрыть плеер'],
    'Текст': ['Фон текста песни', 'Перевести текст песни'],
    'Обложка': ['Увеличить обложку', 'Закрыть обложку', 'Смотреть обложку'],
    'Чат': ['Отменить выделение', 'Отправить сообщение', 'Загрузить сообщения'],
    'Обновления': ['Доступно обновление', 'Скачать обновление',
                     'Обновление скачивается', 'Обновление SocialNet загружено'],
}
MARKERS = set(sum(CHECKS.values(), []))
ANDROID_SUITES = {
    'MusicStatusBarTest', 'MusicPanelsTest', 'PlayerPanelTest', 'ChatHistoryPanelTest',
    'ReactionUpdateTest', 'DirectoryFiltersTest', 'UpdatePolicyTest', 'UpdateDeliveryTest',
    'MusicKaraokeTest', 'PlayerAnimationTest', 'MusicArtworkTest', 'ChatParityTest',
    'MusicSpectrumTest', 'ChatMessagePolicyTest',
}


def source_tests(folder):
    """Read only the named Gradle suites. Never embed system output or environment properties."""
    cases = {}
    for suite in sorted(ANDROID_SUITES):
        class_name = 'com.socialnet.mobile.' + suite
        xml = folder / f'TEST-{class_name}.xml'
        if not xml.is_file():
            continue
        root = ET.parse(xml).getroot()
        tests = root.findall('testcase')
        if (root.get('name') != class_name or not tests or len(tests) != int(root.get('tests', -1))
                or any(c.get('classname') != class_name for c in tests)):
            raise ValueError(f'Incomplete results for {suite}')
        failures = 0
        for test in tests:
            key = suite + '.' + test.attrib['name']
            if key in cases:
                raise ValueError('Duplicate test ' + key)
            passed = not any(test.find(tag) is not None for tag in ('skipped','failure','error'))
            cases[key] = passed
            failures += int(not passed)
        if failures != sum(int(root.get(k,0)) for k in ('skipped','failures','errors')):
            raise ValueError('Inconsistent result counts for ' + suite)
    if not cases:
        raise ValueError('No Android tests in report directory')
    return cases


def source_comparison(old_dir, new_dir):
    old, new = source_tests(old_dir), source_tests(new_dir)
    shared = old.keys() & new.keys()
    missing = sorted(ANDROID_SUITES - {name.split('.')[0] for name in new})
    return dict(baseline=len(old), candidate=len(new), common=len(shared),
                added=sorted(new.keys()-old.keys()), removed=sorted(old.keys()-new.keys()),
                missingSuites=missing,
                baselineFailedOrSkipped=sorted(k for k,v in old.items() if not v),
                candidateFailedOrSkipped=sorted(k for k,v in new.items() if not v),
                passed=not missing and len(shared)==len(old) and all(new.values()) and all(old.values()))


def dex_labels(data):
    # The monitored Russian UI strings have identical UTF-8 and DEX MUTF-8 bytes.
    if not data.startswith(b'dex\n') or len(data) < 112:
        raise ValueError('Bad DEX header')
    count, offset = struct.unpack_from('<II', data, 56)
    if count > 2_000_000 or (count and offset < 112) or offset + count*4 > len(data):
        raise ValueError('Bad DEX table')
    markers = {s.encode(): s for s in MARKERS}
    for pos, in struct.iter_unpack('<I', data[offset:offset+4*count]):
        for _ in range(5):
            if pos >= len(data):
                raise ValueError('String outside DEX')
            pos += 1
            if data[pos-1] < 128:
                break
        else:
            raise ValueError('Bad string length')
        end = data.find(b'\0', pos, pos+180)
        if end > pos:
            match = markers.get(bytes(data[pos:end]))
            if match:
                yield match


def inspect_apk(path, aapt):
    with path.open('rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()
    output = subprocess.check_output([aapt, 'dump', 'badging', path], text=True, timeout=60)
    package = re.search(r"^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'", output)
    if not package or package[1] != 'com.socialnet.mobile':
        raise ValueError('Expected a SocialNet Android application')
    with zipfile.ZipFile(path) as apk:
        if sum(m.file_size for m in apk.infolist()) > 1_500_000_000 or apk.testzip():
            raise ValueError('Oversized or corrupted APK')
        found = set()
        for member in apk.infolist():
            if re.fullmatch(r'classes\d*\.dex', member.filename):
                if member.file_size > 160_000_000:
                    raise ValueError('Oversized DEX')
                found.update(dex_labels(apk.read(member)))
    if not found:
        raise ValueError('No comparable interface labels found')
    return dict(version=package[3], code=int(package[2]), sha256=digest, labels=sorted(found))


def compare(old, new):
    a, b = set(old['labels']), set(new['labels'])
    return {'versionIncreased': new['code'] > old['code'],
            'lost': sorted(a-b), 'added': sorted(b-a),
            'missing': sorted(MARKERS-b),
            'coverage': {name: [len(set(labels)&a), len(set(labels)&b),len(labels)]
                         for name, labels in CHECKS.items()}}


def run_web(static, work, report):
    # Always run the same harness. A historical tree supplies assets only.
    (work/'tools').mkdir(parents=True)
    (work/'static').symlink_to(static.resolve(),target_is_directory=True)
    results = {}
    for name in ['music-player', 'chat-design']:
        script = f'test-{name}.cjs'
        shutil.copyfile(ROOT/'web/tools'/script,work/'tools'/script)
        target = report/name
        target.mkdir(parents=True)
        env = dict(os.environ, QA_OUTPUT=str(target.resolve()))
        try:
            with (target/'test.log').open('w') as log:
                test = subprocess.run(['node',work/'tools'/script],env=env,
                         stdout=log, stderr=subprocess.STDOUT,timeout=135)
            output = (target/'test.log').read_text(errors='replace')
            line = re.search(re.escape(script)+r':(\d+)',output)
            count = len(list(target.glob('*.png')))
            results[name] = dict(ok=test.returncode == 0 and 'PASS:' in output and count > 0,
                                 step=int(line[1]) if line else None,
                                 screenshots=count)
        except subprocess.TimeoutExpired:
            results[name] = dict(ok=False, error='timeout')
    return results


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('baseline',type=Path)
    p.add_argument('candidate',type=Path)
    p.add_argument('--aapt',default='aapt2')
    p.add_argument('--report',type=Path,required=True)
    p.add_argument('--web-base',type=Path,help='Trusted older web/static directory')
    p.add_argument('--web-current',type=Path,default=ROOT/'web/static')
    p.add_argument('--junit',nargs=2,type=Path,metavar=('OLD','NEW'),
                   help='Fresh testDebugUnitTest XML directories for the two source trees')
    args = p.parse_args()
    args.report.mkdir(parents=True,exist_ok=False)
    old, new = [inspect_apk(f,args.aapt) for f in (args.baseline,args.candidate)]
    delta = compare(old,new)
    ok = delta['versionIncreased'] and not delta['missing'] and not delta['lost']
    result = dict(android={'baseline':old,'candidate':new,**delta,
                           'runtimeVerified':False},web=None)
    if args.junit:
        result['androidTests'] = source_comparison(*args.junit)
        ok = ok and result['androidTests']['passed']
    if args.web_base:
        result['web']={}
        with tempfile.TemporaryDirectory(dir=args.report) as tmp:
            for label,static in [('baseline',args.web_base),('candidate',args.web_current)]:
                result['web'][label]=run_web(static,Path(tmp).resolve()/label,args.report/label)
        ok = ok and all(t['ok'] for suite in result['web'].values() for t in suite.values())
        result['screens'] = review_pairs(args.report)
        ok = ok and bool(result['screens']) and not any(row['missing'] for row in result['screens'])
    result['passedSelectedChecks']=ok
    (args.report/'result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    write_review(args.report, result)
    print(json.dumps({'android':delta,'web':result['web'],
                      'selectedChecksPassed':ok},ensure_ascii=False))
    return 0 if ok else 1


if __name__ == '__main__':
    raise SystemExit(main())
