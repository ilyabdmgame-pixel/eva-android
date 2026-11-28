'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function memoryFile(home = process.env.EVA_RUNTIME_HOME || os.homedir()) {
  return path.join(home, '.config', 'eva', 'memory', 'notes.md');
}

// A bounded tail keeps a large notebook from consuming the whole conversation.
function recentNotes(file = memoryFile()) {
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) return '';
    const length = Math.min(stat.size, 24576);
    const buffer = Buffer.alloc(length);
    const count = fs.readSync(fd, buffer, 0, length, stat.size - length);
    let notes = buffer.toString('utf8', 0, count);
    if (length < stat.size) notes = notes.replace(/^[^\n]*\n?/, '');
    return Array.from(notes.trim()).slice(-6000).join('');
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Не удалось прочитать личную память Евы:', error.code || 'read');
    return '';
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function appendNote(value, file = memoryFile()) {
  const note = value.trim().replace(/\s+/g, ' ');
  if (!note || Array.from(note).length > 1000) throw Error('Запись должна содержать от 1 до 1000 знаков.');
  fs.mkdirSync(path.dirname(file), {recursive:true, mode:0o700});
  const fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_CREAT |
    fs.constants.O_APPEND | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK, 0o600);
  try {
    if (!fs.fstatSync(fd).isFile()) throw Error('Память должна быть обычным файлом.');
    fs.writeSync(fd, '\n- ' + new Date().toISOString().slice(0, 10) + ' · ' + note + '\n');
  } finally { fs.closeSync(fd); }
}

if (require.main === module) {
  try {
    if (process.argv[2] !== 'add' || process.argv.length !== 4) throw Error('conversation-memory.js add "краткая запись"');
    appendNote(process.argv[3]);
    console.log('Запись сохранена.');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = {memoryFile, recentNotes, appendNote};
