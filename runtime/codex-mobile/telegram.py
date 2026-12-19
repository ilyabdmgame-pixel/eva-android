"""Operate Telegram's visible Android UI on the paired phone."""
import base64
import fcntl
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from urllib.parse import quote
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
PKG = 'org.telegram.messenger'
SAVED = {'избранное', 'saved messages'}
GLOBAL = {'глобальный поиск', 'global search'}
END = {'сообщения', 'messages', 'медиа', 'media', 'публикации', 'posts'}
STAMP = re.compile(r'(?:^|\n)(?:Отправлено|Получено|Отредактировано|Sent|Received|Edited)\b[^\n]*\d{1,2}:\d{2}', re.I)


def call(args, timeout=20):
    return subprocess.run(args, text=True, capture_output=True, timeout=timeout)


def bounds(node):
    m = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', node.get('bounds', ''))
    return tuple(map(int, m.groups())) if m else (0, 0, 0, 0)


def edit_fields(root):
    return [n for n in root.iter('node') if n.get('package') == PKG
            and n.get('class') == 'android.widget.EditText' and bounds(n)[3] > bounds(n)[1]]


def title_of(root):
    for bar in root.iter('node'):
        if not any(n.get('content-desc') in ('Назад', 'Back') for n in bar):
            continue
        for group in bar:
            # The profile header contains the dialog title, alongside the Back button.
            if group.get('class') != 'android.widget.FrameLayout':
                continue
            labels = [n.get('text') for n in group.iter('node')
                      if n.get('class') == 'android.widget.TextView' and n.get('text')]
            if labels:
                return labels[0]
    return ''


def search_rows(root, query):
    fields = edit_fields(root)
    if len(fields) != 1 or fields[0].get('text', '').casefold() != query.casefold():
        raise ValueError('Telegram ещё не показал результаты этого поиска.')
    rows = []
    for group in root.iter('node'):
        if not group.get('class', '').endswith('RecyclerView'):
            continue
        scope = 'чаты и контакты'
        for node in group:
            cls = node.get('class', '')
            if cls.endswith('FrameLayout'):
                headings = [n.get('text', '').strip().casefold() for n in node.iter('node')]
                if any(h in END for h in headings):
                    break
                if any(h in GLOBAL for h in headings):
                    scope = 'глобальный поиск'
                continue
            label = node.get('text', '').strip()
            if not cls.endswith('ViewGroup') or not label or '\n' in label:
                continue
            # Telegram exposes a single label with display name and optional @username/status.
            name = label.split(', ')[0]
            username = re.search(r'(?:^|,\s*)(@[A-Za-z0-9_]+)(?=,|\s|$)', label)
            x1,y1,x2,y2 = bounds(node)
            if x1 < x2 and y1 < y2 and y2 > bounds(fields[0])[3]:
                rows.append((name, username[1] if username else '', scope, (x1,y1,x2,y2)))
    return rows


def match_row(rows, query):
    key = query.casefold()
    matches = [r for r in rows if key == (r[1] if query.startswith('@') else r[0]).casefold()]
    if len(matches) != 1:
        raise ValueError('Точных совпадений на экране: %d. Уточни имя или @username.' % len(matches))
    if matches[0][2] == 'глобальный поиск' and not query.startswith('@'):
        raise ValueError('Для адресата из глобального поиска укажи его @username.')
    return matches[0]


def messages(root):
    cells = []
    for lst in root.iter('node'):
        if not lst.get('class', '').endswith('RecyclerView'):
            continue
        for node in lst:
            if node.get('package') != PKG or not node.get('class','').endswith('ViewGroup'):
                continue
            text = (node.get('text') or node.get('content-desc') or '').strip()
            if text and STAMP.search(text):
                cells.append((bounds(node)[1], text))
    return [text for _,text in sorted(cells, key=lambda x:x[0])]


class Phone:
    def __init__(self):
        result = call(['node','-e',"require(process.argv[1]).selected().then(console.log).catch(e=>{console.error(e.message);process.exitCode=1})",str(ROOT/'android-control.js')])
        if result.returncode:
            raise ValueError(result.stderr.strip() or 'ADB не подключён.')
        self.adb = [os.environ.get('EVA_ADB_BIN','/usr/bin/adb'),'-s',result.stdout.strip()]

    def shell(self, *args):
        p = call(self.adb + ['shell',*args])
        if p.returncode or re.search(r'^(Error|SecurityException):',p.stdout,re.M):
            raise ValueError('Android не выполнил действие Telegram.')
        return p.stdout

    def open(self, uri=None):
        if uri:
            self.shell('am','start','--user','0','-a','android.intent.action.VIEW','-d',uri,'-p',PKG)
            return
        launcher = ['-a','android.intent.action.MAIN','-c','android.intent.category.LAUNCHER']
        result = self.shell('cmd','package','resolve-activity','--brief','--user','0',*launcher,'-p',PKG)
        component = next((line.strip() for line in result.splitlines()
                          if re.fullmatch(re.escape(PKG) + r'/[A-Za-z0-9_.$]+', line.strip())), None)
        if not component:
            raise ValueError('Android не нашёл ярлык Telegram.')
        self.shell('am','start','--user','0',*launcher,'-n',component)

    def screen(self):
        p = call(self.adb+['exec-out','uiautomator','dump','/dev/tty'])
        start, end = p.stdout.find('<hierarchy'), p.stdout.rfind('</hierarchy>')
        if start < 0 or end < start:
            raise ValueError('Android не вернул экран Telegram.')
        root = ET.fromstring(p.stdout[start:end+12])
        if not any(n.get('package') == PKG for n in root.iter('node')):
            raise ValueError('Telegram не на переднем плане.')
        return root

    def wait_chat(self, name):
        for _ in range(3):
            root = self.screen()
            if title_of(root).casefold() == name.casefold():
                return root
            time.sleep(.25)
        raise ValueError('Имя открытого чата не подтверждено.')

    def search(self, query):
        self.open('tg://search?query='+quote(query,safe=''))
        previous = None
        for _ in range(4):
            try:
                rows = search_rows(self.screen(),query)
            except ValueError:
                continue
            if rows == previous:
                return rows
            previous = rows
        raise ValueError('Результаты Telegram ещё меняются. Повтори поиск.')

    def dialog(self, query):
        if query.casefold() in SAVED:
            self.open('tg://settings/saved-messages')
            for _ in range(3):
                root = self.screen()
                title = title_of(root)
                if title.casefold() in SAVED:
                    return title,root
            raise ValueError('Telegram не открыл «Избранное».')
        row = match_row(self.search(query),query)
        fresh = match_row(search_rows(self.screen(),query),query)
        if fresh != row:
            raise ValueError('Результаты поиска изменились. Выбери адресата заново.')
        if not re.search(r'topResumedActivity=[^\n]*\bu\d+ '+re.escape(PKG)+r'/', self.shell('dumpsys','activity','activities')):
            raise ValueError('Перед нажатием сменилось приложение.')
        x1,y1,x2,y2 = row[3]
        self.shell('input','tap',str((x1+x2)//2),str((y1+y2)//2))
        return row[0], self.wait_chat(row[0])

    def edit(self, mode, title, body):
        jar = ROOT/'telegram-editor.jar'
        digest = hashlib.sha256(jar.read_bytes()).hexdigest()
        dest = '/data/local/tmp/eva-telegram-'+digest[:16]+'.jar'
        if not call(self.adb+['shell','sha256sum',dest]).stdout.startswith(digest+' '):
            tmp = dest+'.'+str(os.getpid())
            if call(self.adb+['push',str(jar),tmp]).returncode:
                raise ValueError('Не удалось загрузить модуль ввода Telegram.')
            self.shell('chmod','444',tmp)
            self.shell('mv',tmp,dest)
            if not self.shell('sha256sum',dest).startswith(digest+' '):
                raise ValueError('Контрольная сумма модуля ввода не совпала.')
        encode = lambda s:base64.urlsafe_b64encode(s.encode()).decode()
        args = ['uiautomator','runtest',dest,'/system/framework/android.test.base.jar','/system/framework/android.test.runner.jar',
                '-c','org.evaassistant.telegram.Editor#testApply','-e','title',encode(title),'-e','body',encode(body),'-e','mode',mode]
        output = self.shell(*args)
        if 'EVA_TELEGRAM_OK' not in output or 'FAILURES!!!' in output:
            if 'DRAFT_EXISTS' in output:
                raise ValueError('В этом чате уже есть другой черновик.')
            if mode=='send':
                raise ValueError('Отправка не подтверждена. Проверь чат перед повтором.')
            raise ValueError('Не удалось подтвердить чат или вставить текст в поле Telegram.')


def run(phone, args):
    if args == ['open']:
        phone.open()
        phone.screen()
        return 'Открыла Telegram.'
    if len(args) < 2:
        raise ValueError('Укажи название чата или @username.')
    action, query, *extra = args
    query = query.strip()
    if not query or len(query)>120 or any(ord(c)<32 for c in query):
        raise ValueError('Укажи одно имя до 120 символов.')
    if action=='search' and not extra:
        rows=phone.search(query)
        return '\n'.join(f'{name} {handle} · {scope}'.replace('  ·',' ·') for name,handle,scope,_ in rows) or 'Совпадений на экране нет.'
    if action in ('draft','send'):
        if len(extra)!=1 or not extra[0].strip() or len(extra[0])>4096:
            raise ValueError('Нужен текст от 1 до 4096 символов.')
    elif action=='read':
        if extra and (len(extra)!=1 or not re.fullmatch(r'(?:[1-9]|10)',extra[0])):
            raise ValueError('Можно прочитать от 1 до 10 видимых сообщений.')
    elif action!='chat' or extra:
        raise ValueError('Команды Telegram: open, search, chat, draft, send, read.')
    title, root = phone.dialog(query)
    if action=='chat':
        return 'Открыла чат «'+title+'».'
    if action=='read':
        down = [n for n in root.iter('node') if n.get('content-desc','').casefold() in
                ('go to bottom','go to last message','перейти вниз','к последнему сообщению','перейти к последнему сообщению')]
        if down:
            return 'Чат «'+title+'» прокручен вверх. Перейди к последним сообщениям.'
        visible = messages(root)[-int(extra[0] if extra else 1):]
        return '«'+title+'» · последние видимые сообщения\n'+'\n\n'.join(visible) if visible else 'В чате «'+title+'» нет доступных на экране сообщений.'
    body=extra[0]
    phone.edit('draft',title,body)
    root=phone.wait_chat(title)
    fields=edit_fields(root)
    if len(fields)!=1 or fields[0].get('text')!=body:
        raise ValueError('Текст в поле Telegram не подтверждён.')
    if action=='draft':
        return 'Черновик готов в чате «'+title+'».'
    before=messages(root)
    phone.edit('send',title,body)
    for _ in range(3):
        root=phone.wait_chat(title)
        fields=edit_fields(root)
        after=messages(root)
        if after and after!=before and body in after[-1] and len(fields)==1 and fields[0].get('text')!=body:
            return 'Telegram показал исходящее сообщение в чате «'+title+'».'
    return 'Нажала «Отправить» в чате «'+title+'». Появление сообщения в истории не подтверждено.'


def main():
    with (ROOT/'.telegram-ui.lock').open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError('Предыдущая команда Telegram ещё выполняется.')
        print(run(Phone(),sys.argv[1:]))


if __name__=='__main__':
    try: main()
    except (ValueError,OSError,ET.ParseError,subprocess.TimeoutExpired) as e:
        sys.exit('Действие Telegram заняло слишком много времени. Проверь чат перед повтором.' if isinstance(e,subprocess.TimeoutExpired) else str(e))
