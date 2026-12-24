import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const page = await readFile(new URL('../../xvisor/ultra/index.html', import.meta.url), 'utf8');
const cards = page.match(/<li class="u-card"[\s\S]*?<\/li>/g) || [];

test('fifteen tools, each with its own picture, tags, a line to say and its source', () => {
  assert.equal(cards.length, 15);
  const repos = cards.map(card => {
    assert.match(card, /<svg class="u-art"[^>]*aria-label="[^"]+"/);
    assert.equal((card.match(/class="u-tag /g) || []).length, 3);
    assert.match(card, /data-text="ลัคกี้ [^"]+"/);
    return card.match(/https:\/\/github\.com\/[\w.-]+\/[\w.-]+/)[0];
  });
  assert.equal(new Set(repos).size, 15);
});

test('every copy button reports next to itself, and no id is used twice', () => {
  const ids = [...page.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, id] of page.matchAll(/data-status="#([^"]+)"/g)) assert.ok(ids.includes(id), id);
});

test('the filter counts match the cards', () => {
  for (const [, key, count] of page.matchAll(/data-filter="(\w+)"[^>]*>(?:<span[^>]*>[^<]*<\/span>)?[^<]*<small>(\d+)</g)) {
    const have = key === 'all' ? cards.length : cards.filter(card => card.includes(`data-tag="${key}"`)).length;
    assert.equal(have, Number(count), key);
  }
});

test('a class that moves a part of a picture is never put on the page text', () => {
  const moving = new Set([...page.matchAll(/\.(u-\w+)\{animation/g)].map(m => m[1]));
  let text = page.replace(/<style[\s\S]*?<\/style>/g, '');
  // pictures can hold pictures: take the innermost out until none is left
  for (let before = ''; before !== text;) { before = text; text = text.replace(/<svg(?:(?!<svg)[\s\S])*?<\/svg>/g, ''); }
  const used = [...text.matchAll(/class="([^"]+)"/g)].flatMap(m => m[1].split(/\s+/));
  assert.ok(moving.size > 10);
  assert.deepEqual(used.filter(name => moving.has(name)), []);
});
