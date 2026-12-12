"""Contracts shared by the Android host, launcher and chat."""
from html.parser import HTMLParser
from pathlib import Path
import unittest
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / 'app/src/main'
RES = APP / 'res'
A = '{http://schemas.android.com/apk/res/android}'


class Controls(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.ids = []
        self.references = set()
        self.feed(path.read_text(encoding='utf-8'))
        self.close()

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if 'id' in values:
            self.ids.append(values['id'])
        for key in ('aria-controls', 'aria-labelledby', 'for'):
            self.references.update(values.get(key, '').split())


class VioletUiTest(unittest.TestCase):
    def test_controls_are_unique_and_references_resolve(self):
        for page, needed in (
            (APP / 'assets/home/index.html', {'eva-actions', 'alarms', 'linux-fold', 'focus-actions'}),
            (ROOT / 'runtime/codex-mobile/index.html',
             {'violet-actions', 'action-tray', 'reading-mode', 'find-text', 'form'}),
        ):
            with self.subTest(page=page):
                controls = Controls(page)
                self.assertEqual(len(controls.ids), len(set(controls.ids)))
                self.assertFalse((needed | controls.references) - set(controls.ids))

    def test_android_entries(self):
        app = ET.parse(APP / 'AndroidManifest.xml').find('application')
        tile = app.find("service[@%sname='ru.eva.envtest.EvaQuickTile']" % A)
        self.assertEqual(tile.get(A+'permission'), 'android.permission.BIND_QUICK_SETTINGS_TILE')
        self.assertEqual(tile.get(A+'exported'), 'true')
        self.assertEqual(tile.find('intent-filter/action').get(A+'name'),
                         'android.service.quicksettings.action.QS_TILE')
        widget = app.find("receiver[@%sname='ru.eva.envtest.EvaWidget']" % A)
        self.assertEqual(widget.get(A+'exported'), 'false')
        self.assertEqual(widget.find('meta-data').get(A+'resource'), '@xml/eva_widget_info')
        self.assertEqual(widget.find('intent-filter/action').get(A+'name'),
                         'android.appwidget.action.APPWIDGET_UPDATE')

    def test_widget_has_four_named_controls_without_previews_or_polling(self):
        info = ET.parse(RES / 'xml/eva_widget_info.xml').getroot()
        self.assertEqual(info.get(A+'updatePeriodMillis'), '0')
        self.assertEqual(info.get(A+'initialLayout'), '@layout/eva_widget')
        view = ET.parse(RES / 'layout/eva_widget.xml').getroot()
        self.assertEqual([button.get(A+'id') for button in view],
                         ['@+id/eva_' + k for k in ('chat', 'notes', 'tasks', 'actions')])
        for child in view:
            self.assertEqual(child.tag, 'ImageButton')
            self.assertTrue(child.get(A+'contentDescription'))
        for el in view.iter():
            for value in el.attrib.values():
                if value.startswith('@drawable/'):
                    name = value.split('/')[1]
                    self.assertTrue(any(RES.glob('drawable*/' + name + '.*')), value)
        for key in ('actions', 'notes', 'tasks', 'materials'):
            icon = ET.parse(RES / ('drawable/shortcut_' + key + '.xml')).getroot()
            self.assertEqual(icon.tag, 'vector')
            self.assertTrue(icon.findall('.//path'))
