'use strict';

(() => {
  function parse(text) {
    text=text.replace(/\r\n?/g,'\n');
    const structured = /```[ \t]*eva-poll\s*([\s\S]*?)\s*```/i.exec(text);
    if (structured) {
      try {
        const {question, options} = JSON.parse(structured[1]);
        if (typeof question === 'string' && question.trim() && question.length <= 300 &&
            Array.isArray(options) && options.length >= 2 && options.length <= 5 &&
            options.every(value => typeof value === 'string' && value.trim() && value.length <= 120)) {
          return {question: question.trim(), options: options.map(value => value.trim()),
            text: (text.slice(0, structured.index) + text.slice(structured.index + structured[0].length)).trim()};
        }
      } catch {}
      return null;
    }

    // Recognize a short question followed by a list of choices at the end of the reply.
    // Ordinary lists and code examples stay as written.
    if (text.includes('```')) return null;
    const lines = text.trim().split(/\r?\n/);
    const options = [];
    while (lines.length) {
      if(options.length&&!lines.at(-1).trim()){lines.pop();continue}
      const entry = /^(?:(?:\*\*)?\d{1,2}[.)](?:\*\*)?|[-*•–—])\s+(.{1,120})$/.exec(lines.at(-1).trim());
      if (!entry) break;
      options.unshift(entry[1].trim().replace(/^\*\*(.+)\*\*$/, '$1'));
      lines.pop();
    }
    if (options.length < 2 || options.length > 5 || new Set(options).size !== options.length) return null;
    while (lines.length && !lines.at(-1).trim()) lines.pop();
    const clean = line => line?.trim().replace(/^#{1,6}\s+/, '').replace(/^\*\*(.+)\*\*$/, '$1') || '';
    let question = clean(lines.pop());
    if (/^(варианты(?: ответа)?|выбери(?: один)? вариант)\s*:?$/i.test(question)) {
      while (lines.length && !lines.at(-1).trim()) lines.pop();
      if (clean(lines.at(-1)).endsWith('?')) question = clean(lines.pop());
    }
    const prompt = /^(?:выбери|выберите|что выбираешь|какой вариант|как поступим)[^?]*:$/i;
    if (question.length > 300 || !(question.endsWith('?') || prompt.test(question))) return null;
    return {question, options, text: lines.join('\n').trim()};
  }

  if (typeof module === 'object' && module.exports) module.exports = {parse};
  else globalThis.EvaQuestions = {parse};
})();
