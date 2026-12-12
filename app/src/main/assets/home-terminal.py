"""Relay a private Android Home session to the Linux PTY over inherited pipes."""
import base64
import errno
import fcntl
import json
import locale
import os
import pty
import select
import signal
import struct
import sys
import termios

pid, master = pty.fork()
if pid == 0:
    work = '/root/eva-workshop'
    os.chdir(work if os.path.isdir(work) else '/root')
    os.environ.pop('LC_ALL', None)
    for name in ('C.UTF-8', 'C.utf8', 'C'):
        try:
            locale.setlocale(locale.LC_CTYPE, name)
            os.environ['LANG'] = os.environ['LC_CTYPE'] = name
            break
        except locale.Error:
            continue
    os.environ.update(TERM='xterm-256color', PS1=r'\[\033]2;\w\007\]\[\033[32m\]\w\[\033[0m\] \$ ')
    if os.path.exists('/bin/bash'):
        os.execv('/bin/bash', ['bash', '--noprofile', '--norc', '-i'])
    os.execv('/bin/sh', ['sh', '-i'])

pending = b''
try:
    while True:
        ready, _, _ = select.select([0, master], [], [])
        if master in ready:
            try:
                block = os.read(master, 8192)
            except OSError as error:
                if error.errno == errno.EIO:
                    break
                raise
            if not block:
                break
            sys.stdout.buffer.write(block)
            sys.stdout.buffer.flush()
        if 0 in ready:
            block = os.read(0, 16384)
            if not block:
                break
            pending += block
            while b'\n' in pending:
                line, pending = pending.split(b'\n', 1)
                msg = json.loads(line)
                if 'data' in msg:
                    data = memoryview(base64.b64decode(msg['data'], validate=True))
                    while data:
                        data = data[os.write(master, data):]
                else:
                    fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack('HHHH', msg['rows'], msg['cols'], 0, 0))
finally:
    os.close(master)
    try:
        os.killpg(pid, signal.SIGHUP)
    except ProcessLookupError:
        pass
    os.waitpid(pid, 0)
