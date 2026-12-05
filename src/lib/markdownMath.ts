const SINGLE_LINE_DISPLAY_MATH = /^(\s*)\$\$([^\n]*?)\$\$\s*$/;

/**
 * remark-math only treats $$…$$ as display math when the fences sit on their own lines: rewrites
 * single-line $$…$$ paragraphs into that form. Each of the three lines keeps the original line's
 * indentation, so math inside a list item stays in the list item. Fenced code is left alone.
 */
export function normalizeMathBlocks(markdown: string): string {
  const lines = markdown.split('\n');
  let inFencedCode = false;

  return lines
    .map((line) => {
      // Track fenced code blocks (``` ... ```) so we never touch math inside them.
      if (/^\s*```/.test(line)) {
        inFencedCode = !inFencedCode;
        return line;
      }
      if (inFencedCode) {
        return line;
      }

      const match = line.match(SINGLE_LINE_DISPLAY_MATH);
      if (!match) {
        return line;
      }

      const [, indent, content] = match;
      // Non-empty content that itself contains no further `$$` (i.e. not two
      // adjacent display-math expressions on one line).
      if (content.trim().length === 0 || content.includes('$$')) {
        return line;
      }

      return `${indent}$$\n${indent}${content}\n${indent}$$`;
    })
    .join('\n');
}
