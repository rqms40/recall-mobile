// A small, inert subset for model text. Memory originals always stay literal.
// Nothing here creates HTML, remote image requests or actionable links.
type Run = { kind: 'text' | 'bold' | 'italic' | 'code'; text: string };
export type Block =
  | { kind: 'code'; language: string; content: string }
  | { kind: 'paragraph'; runs: Run[] }
  | { kind: 'item'; prefix: string; runs: Run[] };

function inline(line: string): Run[] {
  const runs: Run[] = [];
  let start = 0;
  for (const match of line.matchAll(/`([^`\n]+)`|\*\*([^*\n]+)\*\*|(?<!\*)\*([^*\n]+)\*(?!\*)/gu)) {
    if (match.index > start) runs.push({ kind: 'text', text: line.slice(start, match.index) });
    const [, code, bold, italic] = match;
    runs.push({ kind: code ? 'code' : bold ? 'bold' : 'italic', text: (code ?? bold ?? italic)! });
    start = match.index + match[0].length;
  }
  if (start < line.length) runs.push({ kind: 'text', text: line.slice(start) });
  return runs;
}

export function formatChat(text: string) {
  const blocks: Block[] = [];
  const lines = text.replace(/\r\n?/gu, '\n').split('\n');
  let paragraph: string[] = [];
  function finish() {
    if (!paragraph.length) return;
    blocks.push({ kind: 'paragraph', runs: inline(paragraph.join('\n')) });
    paragraph = [];
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const fence = /^\s*```([\w+-]*)\s*$/u.exec(line);
    const item = /^\s*([-*•]|\d{1,3}[.)])\s+(.+)$/u.exec(line);
    if (fence) {
      finish();
      const body: string[] = [];
      while (++i < lines.length && !/^\s*```\s*$/u.test(lines[i]!)) body.push(lines[i]!);
      blocks.push({ kind: 'code', language: fence[1] ?? '', content: body.join('\n') });
    } else if (item) {
      finish();
      blocks.push({
        kind: 'item',
        prefix: item[1]!.length === 1 ? '•' : item[1]!,
        runs: inline(item[2]!),
      });
    } else if (!line.trim()) finish();
    else paragraph.push(line);
  }
  finish();
  return blocks;
}

export function plainText(text: string) {
  const blocks = formatChat(text);
  return blocks
    .map((block, i) => {
      const join =
        i === 0 ? '' : block.kind === 'item' && blocks[i - 1]?.kind === 'item' ? '\n' : '\n\n';
      if (block.kind === 'code') return join + block.content;
      return (
        join +
        (block.kind === 'item' ? block.prefix + ' ' : '') +
        block.runs.map((r) => r.text).join('')
      );
    })
    .join('');
}

const pageSize = 24;
export function pageOf<T extends { id: string }>(turns: T[], anchor?: string) {
  const found = anchor === undefined ? -1 : turns.findIndex((t) => t.id === anchor);
  const start = found < 0 ? Math.max(0, turns.length - pageSize) : found;
  return {
    rows: turns.slice(start),
    older: start ? turns[Math.max(0, start - pageSize)]?.id : undefined,
  };
}
export function nearLatest(reader: boolean, offset: number, height: number, window: number) {
  return (reader ? height - window - offset : offset) <= 88;
}
