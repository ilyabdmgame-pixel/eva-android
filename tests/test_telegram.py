import importlib.util
from pathlib import Path
import tempfile
import unittest
from xml.etree import ElementTree as ET

path = Path(__file__).resolve().parents[1]/'runtime/codex-mobile/telegram.py'
spec = importlib.util.spec_from_file_location('telegram_ui', path)
tg = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tg)


class TelegramTests(unittest.TestCase):
    def test_exact_recipient(self):
        local = ('Друг','@one','чаты и контакты',(0,10,40,50))
        glob = ('Друг','@two','глобальный поиск',(0,60,40,100))
        with self.assertRaises(ValueError): tg.match_row([local,glob],'Друг')
        with self.assertRaises(ValueError): tg.match_row([glob],'Друг')
        self.assertEqual(tg.match_row([local,glob],'@TWO'),glob)
        with self.assertRaises(ValueError): tg.match_row([local],'Дру')

    def test_reads_bubbles_in_screen_order_excluding_draft(self):
        root=ET.Element('hierarchy')
        lst=ET.SubElement(root,'node',{'class':'androidx.recyclerview.widget.RecyclerView'})
        for y,body in [(100,'Вторая реплика'),(20,'Первая реплика')]:
            ET.SubElement(lst,'node',{'class':'android.view.ViewGroup','package':tg.PKG,'text':body+'\nОтправлено в 21:02, Прочитано','bounds':f'[2,{y}][80,{y+15}]'})
        ET.SubElement(root,'node',{'class':'android.widget.EditText','text':'Черновик'})
        self.assertEqual([x.splitlines()[0] for x in tg.messages(root)],['Первая реплика','Вторая реплика'])
