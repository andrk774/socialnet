import hashlib
import json
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET

from PIL import Image
from release_compare import ANDROID_SUITES, MARKERS, compare, dex_labels, source_comparison
from release_review import review_pairs, write_review


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def test_marker_loss_and_version_reversal(self):
        label = 'Смотреть обложку'
        delta = compare(dict(code=39, labels=MARKERS), dict(code=38, labels=MARKERS-{label}))
        self.assertEqual(delta['lost'], [label])
        self.assertEqual(delta['missing'], [label])
        self.assertFalse(delta['versionIncreased'])

    def test_dex_uses_string_table(self):
        label = 'Анимация плеера'
        raw = bytearray(116)
        raw[:8] = b'dex\n039\x00'
        struct.pack_into('<II', raw, 56, 1, 112)
        struct.pack_into('<I', raw, 112, 116)
        raw.extend(bytes([len(label)]) + label.encode() + b'\0' + 'Закрыть плеер'.encode() + b'\0')
        self.assertEqual(list(dex_labels(raw)), [label])
        for bad in [b'not dex',raw[:112],raw[:116],raw[:116]+b'\xff'*5]:
            with self.assertRaises(ValueError):
                list(dex_labels(bad))

    def test_pixels_and_missing_screens(self):
        a, b = (self.root / side / 'music-player' for side in ['baseline', 'candidate'])
        for d in [a,b]:
            d.mkdir(parents=True)
            Image.new('RGB',(3,3),'black').save(d/'music-full.png')
        self.assertEqual(review_pairs(self.root)[0]['status'],'Совпадают')
        Image.new('RGB',(3,3),'red').save(b/'music-full.png')
        self.assertEqual(review_pairs(self.root)[0]['status'],'Есть отличия')
        Image.new('RGB',(3,4),'red').save(b/'music-full.png')
        self.assertEqual(review_pairs(self.root)[0]['status'],'Разные размеры')
        Image.new('RGB',(1,1),'red').save(b/'failure.png')
        self.assertEqual(review_pairs(self.root)[0]['missing'],['baseline'])

    def test_junit_missing_and_failed_cases(self):
        old, new = self.root/'a', self.root/'b'
        old.mkdir()
        new.mkdir()

        def report(folder, suite, case='name', skip=False):
            classname = 'com.socialnet.mobile.' + suite
            root = ET.Element('testsuite', name=classname, tests='1', skipped=str(int(skip)))
            test = ET.SubElement(root,'testcase',name=case,classname=classname)
            if skip:
                ET.SubElement(test,'skipped')
            ET.ElementTree(root).write(folder/('TEST-'+classname+'.xml'))

        report(old,'PlayerPanelTest')
        with self.assertRaises(ValueError):
            source_comparison(old,new)
        report(new,'PlayerPanelTest')
        self.assertFalse(source_comparison(old,new)['passed'])
        for suite in ANDROID_SUITES:
            report(new, suite)
        self.assertTrue(source_comparison(old,new)['passed'])
        report(new,'PlayerPanelTest',skip=True)
        self.assertFalse(source_comparison(old,new)['passed'])
        report(new,'PlayerPanelTest','other')
        self.assertEqual(source_comparison(old,new)['removed'],['PlayerPanelTest.name'])

    def test_html_escapes_manifest(self):
        apk = dict(version='<script>', code=1, labels=list(MARKERS))
        android = dict(baseline=apk, candidate=apk, **compare(apk,apk))
        write_review(self.root,dict(android=android, web=None, passedSelectedChecks=False))
        html = (self.root/'index.html').read_text()
        self.assertIn('&lt;script&gt;',html)
        self.assertNotIn('<script>',html)

    def test_staging_rejects_other_apk_and_incomplete_report_before_any_copy(self):
        # Run a private copy so the actual downloads directory is never touched.
        script = self.root/'android-native/prepare-update.py'
        script.parent.mkdir()
        shutil.copyfile(Path(__file__).resolve().parents[1]/'android-native/prepare-update.py',script)
        apk = self.root/'fixture.apk'
        apk.write_bytes(b'fixture')
        comparison = self.root/'report.json'
        command = [sys.executable, str(script), '--apk', str(apk), '--channel', 'debug',
                   '--version-code','39','--version-name','0.2.24','--comparison',str(comparison)]
        info = dict(version='0.2.24',code=39,sha256=hashlib.sha256(apk.read_bytes()).hexdigest())
        report = dict(android=dict(candidate=info),passedSelectedChecks=True,
                      androidTests=dict(passed=True),screens=[{}])
        out = self.root/'web/static/downloads/android'
        def stage():
            comparison.write_text(json.dumps(report))
            return subprocess.run(command,capture_output=True,timeout=5).returncode
        self.assertNotEqual(stage(),0)
        report['web'] = {side: {suite:dict(ok=True) for suite in ['music-player','chat-design']}
                         for side in ['baseline','candidate']}
        apk.write_bytes(b'other')
        self.assertNotEqual(stage(),0)
        self.assertFalse(out.exists())
        apk.write_bytes(b'fixture')
        self.assertEqual(stage(),0)
        self.assertEqual(json.loads((out/'debug.json').read_text())['sha256'],info['sha256'])


if __name__=='__main__':
    unittest.main()
