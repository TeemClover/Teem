import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const page = await readFile(new URL('../../xvisor/ultra/index.html', import.meta.url), 'utf8');
const cards = page.match(/<li class="u-card"[\s\S]*?\n      <\/li>/g) || [];

test('fifteen tools, each with its own picture, tags, a line to say and its source', () => {
  assert.equal(cards.length, 15);
  const repos = cards.map(card => {
    assert.match(card, /<(svg class="u-art"|video class="u-art u-film" src="[^"]+" poster="[^"]+")[^>]*aria-label="[^"]+"/);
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

test('Lucky opens five sets of three, and every step has its cards', () => {
  const steps = [...page.matchAll(/data-step="(\d)"/g)].map(m => m[1]);
  assert.deepEqual(steps, ['1', '2', '3', '4', '5']);
  for (const step of steps) assert.equal(cards.filter(card => card.includes(`data-set="${step}"`)).length, 3, step);
  assert.match(page, /<button class="g-stage" id="gStage" type="button"/);
  // the script hides cards; the page itself never does, so nothing is lost without it
  assert.ok(cards.every(card => !/^<li[^>]* hidden/.test(card)));
});

test('tools that DK-103 or DK-108 already use say so', () => {
  const have = Object.fromEntries(cards.filter(card => card.includes('u-have')).map(card => [card.match(/ id="([^"]+)"/)[1], card.match(/class="u-have[^"]*"><b>([^<]+)</)[1]]));
  assert.deepEqual(Object.keys(have).sort(), ['ffmpeg', 'ffmpeg-skill', 'gsap-skills', 'motion-skills', 'whisper']);
  for (const id of ['ffmpeg', 'whisper']) assert.equal(have[id], '✓ มีใน DK-103 แล้ว');
  for (const id of ['ffmpeg-skill', 'gsap-skills', 'motion-skills']) assert.match(have[id], /ทำได้บางส่วนแล้ว/);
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

test('the ten optional tools stay folded, are not in the install line, and show a reason, a price and an example', async () => {
  const fold = page.match(/<!--extras-->[\s\S]*?<\/details>|<details class="x-more">[\s\S]*?<\/details>/)[0];
  const extra = fold.match(/<li class="x-card"[\s\S]*?<\/li>/g);
  assert.equal(extra.length, 10);
  for (const card of extra) {
    assert.match(card, /<svg [^>]*aria-label="ตัวอย่าง: [^"]+"/);
    assert.match(card, /ลงเมื่อ<\/small>[^<]+/); assert.match(card, /class="x-cost[^"]*">[^<]+/); assert.match(card, /data-text="ลัคกี้ /);
  }
  const install = page.match(/data-text="([^"]*ติดตั้ง Lucky Ultra[^"]*)"/)[1];
  for (const name of ['Firecrawl', 'Perplexity', 'Composio', 'TinyFish', 'PostHog', 'Postiz', 'Humanizer']) assert.ok(!install.includes(name));
  assert.match(install, /myClover ID/);
});

test('the films and pictures the page names are there, and small enough for a phone', async () => {
  const { stat } = await import('node:fs/promises');
  const files = [...page.matchAll(/(?:src|poster)="\/xvisor\/ultra\/([\w-]+\.(?:mp4|webp))/g)].map(m => m[1]);
  assert.ok(files.length >= 5);
  for (const file of files) assert.ok((await stat(new URL('../../xvisor/ultra/' + file, import.meta.url))).size < 900_000, file);
});

test('the goals ask Lucky to follow up, and promise no views or income', () => {
  const dream = page.match(/<!--dream-->[\s\S]*?<!--\/dream-->/)?.[0] || page.slice(page.indexOf('id="dream"'));
  assert.equal((dream.match(/data-text="ลัคกี้ [^"]*จดเป็นเป้าหมายของพี่[^"]*"/g) || []).length, 3);
  assert.doesNotMatch(dream, /ล้านวิว|รายได้|รวย|การันตี/);
});
