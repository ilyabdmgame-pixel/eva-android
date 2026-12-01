import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'runtime/codex-mobile/android-control.js'
PACKAGE = 'test.eva.app'

class ControlsTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name)
        self.adb = self.work/'adb'
        self.calls = self.work/'calls'
        self.layout = self.work/'screen'
        self.config = self.work/'config'
        self.config.write_text('{"port":12345}')
        self.adb.write_text("""#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
p = Path(__file__).parent
args = sys.argv[1:]
with (p/'calls').open('a') as f: print(json.dumps(args), file=f)
if args == ['devices']: print('List of devices attached\\n127.0.0.1:12345\\tdevice')
elif 'uiautomator' in args: print((p/'screen').read_text() + 'UI hierchary dumped')
elif 'dumpsys' in args: print('topResumedActivity=ActivityRecord{abc u0 ' + os.environ['TOP_APP'] + '/.MainActivity t1}')
elif 'input' not in args: sys.exit(2)
""")
        self.adb.chmod(0o700)

    def cli(self, *args, top=PACKAGE):
        return subprocess.run(['node', SCRIPT, *args], env=dict(os.environ,
            EVA_ADB_CONFIG=str(self.config), EVA_ADB_BIN=str(self.adb), TOP_APP=top),
            text=True,capture_output=True,timeout=12)

    def screen(self, *nodes):
        root = ET.Element('hierarchy')
        for attrs in nodes:
            ET.SubElement(root, 'node', {'package':PACKAGE,'bounds':'[10,12][50,64]',
                'clickable':'true','enabled':'true','resource-id':'mic',**attrs})
        self.layout.write_bytes(ET.tostring(root, encoding='utf-8'))

    def test_tap_reads_fresh_layout_and_uses_existing_transport(self):
        self.screen({}, {'enabled':'false'}, {'package':'different.app'})
        out = self.cli('tap-id', PACKAGE, 'mic')
        self.assertEqual(out.returncode,0,out.stderr)
        calls = [json.loads(x) for x in self.calls.read_text().splitlines()]
        self.assertEqual(len(calls),4)
        self.assertEqual(calls[-1],['-s','127.0.0.1:12345','shell','input','tap','30','38'])

    def test_tap_refuses_duplicates_missing_and_switched_app(self):
        for nodes, top in [([{},{}],PACKAGE),([{'resource-id':'else'}],PACKAGE),([{}],'different.app')]:
            self.screen(*nodes)
            self.assertNotEqual(self.cli('tap-id',PACKAGE,'mic',top=top).returncode,0)
        self.assertNotIn('"input"', self.calls.read_text())

    def test_list_omits_typed_values_and_invisible_controls(self):
        self.screen({'text':'my private draft','class':'android.widget.EditText'},
                    {'password':'true','content-desc':'secret'},
                    {'text':'A & B'}, {'bounds':'[0,0][0,0]'})
        out=self.cli('ui',PACKAGE)
        self.assertEqual(out.returncode,0,out.stderr)
        self.assertEqual([x['label'] for x in json.loads(out.stdout)],['','','A & B'])

if __name__ == '__main__':
    unittest.main()
