import { describe, expect, it } from 'vitest';

import { md } from '../src/render/markdown';

describe('md', () => {
  it('renders the subset the brain writes', () => {
    expect(md('# Title\n\nText in **bold** and `code`.')).toBe(
      '<h2>Title</h2><p>Text in <strong>bold</strong> and <code>code</code>.</p>'
    );
    expect(md('- a\n- b\n\n1. x')).toBe('<ul><li>a</li><li>b</li></ul><ol><li>x</li></ol>');
    expect(md('| a | b |\n|---|---|\n| 1 | 2 |')).toBe(
      '<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>'
    );
    expect(md('```\n<b>\n```')).toBe('<pre>&lt;b&gt;</pre>');
    expect(md('[link](https://example.com)')).toBe(
      '<p><a href="https://example.com" target="_blank" rel="noreferrer">link</a></p>'
    );
  });

  it('escapes HTML and ignores non-http links', () => {
    expect(md('<img onerror=x>')).toBe('<p>&lt;img onerror=x&gt;</p>');
    expect(md('[x](javascript:alert(1))')).toBe('<p>[x](javascript:alert(1))</p>');
  });

  it('does not hang on a lone table row', () => {
    expect(md('| only a row')).toBe('<p>| only a row</p>');
  });
});
