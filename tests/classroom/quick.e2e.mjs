/** The short hands-on lessons, driven as a learner would. External AI sites are never opened. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LESSONS } from '../../tools/classroom-quick/lessons.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const { chromium } = await import(process.env.FRONTDOOR_PLAYWRIGHT ? pathToFileURL(process.env.FRONTDOOR_PLAYWRIGHT).href : 'playwright');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    let file = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
    if (!file.startsWith(root)) throw new Error('Invalid path');
    if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
    res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream' }); res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('Not found'); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const output = process.env.CLASSROOM_PROOF_DIR || await mkdtemp(path.join(tmpdir(), 'classroom-quick-'));
const browser = await chromium.launch({ executablePath: process.env.FRONTDOOR_CHROME, headless: true });
const errors = [], pass = name => console.log('PASS ' + name);
async function open(options = {}, setup) {
  const context = await browser.newContext({ reducedMotion: 'reduce', ...options });
  await context.route('**/*', route => { const url = new URL(route.request().url()); return url.pathname.startsWith('/api/') ? route.fulfill({ json: { ok: true } }) : url.origin === base ? route.continue() : route.abort(); });
  await context.addInitScript(() => { window.__copied = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { if (window.__deny) throw new Error('denied'); window.__copied.push(t); } } }); });
  if (setup) await context.addInitScript(setup);
  const page = await context.newPage(); page.setDefaultTimeout(6000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400 && r.url().startsWith(base)) errors.push(`${r.status()} ${r.url()}`); });
  return { context, page };
}
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
try {
  for (const width of [320, 390, 1440]) {
    const { context, page } = await open({ viewport: { width, height: 844 }, isMobile: width < 700, hasTouch: width < 700 });
    await page.goto(`${base}/classroom/lesson-0.html`);
    assert.ok(await overflow(page) <= 0, `lesson 0 fits ${width}px`);
    await page.locator('.q-go').click(); await page.waitForURL('**/free-ai.html');
    await page.locator('[data-pick="claude"]').click();
    await page.locator('#qTopic').fill('ร้านซอสพริกของแม่ "เผ็ด" <b>');
    for (const [index, lesson] of LESSONS.entries()) {
      if (index) await page.waitForURL(`**/${lesson.id}.html`);
      assert.equal(await page.locator('.q-step').count(), 3); assert.equal(await page.locator('.q-step[open]').count(), 1, 'only the current step is open');
      if (width === 390) { const h = await page.evaluate(() => document.documentElement.scrollHeight); assert.ok(h < 3000, `${lesson.id} stays short (${h}px)`); await page.screenshot({ path: path.join(output, `${lesson.id}.png`), fullPage: true }); }
      for (let i = 0; i < 3; i++) {
        const step = page.locator(`#step-${i + 1}`); assert.equal(await step.getAttribute('open') !== null, true);
        if (lesson.steps[i].taste) { assert.equal(await step.locator('.q-card').isVisible(), false); await step.locator('[data-taste-chips] button').nth(1).click(); await step.locator('[data-taste-chips] button').nth(2).click(); }
        if (lesson.steps[i].who) await step.locator('[data-who-chips] button').nth(2).click();
        for (const card of await step.locator('.q-card').all()) {
          if (!await card.isVisible()) continue;
          await page.evaluate(() => { window.__copied.length = 0; }); await card.locator('[data-copy]').click();
          await card.locator('[data-copy][data-ok="true"]').waitFor();
          const text = await page.evaluate(() => window.__copied[0]);
          assert.ok(text.length > 40); assert.doesNotMatch(text, /\{|\}|undefined|งานของฉัน/, `${lesson.id} step ${i + 1} is filled in`);
          if (JSON.stringify(lesson.steps[i]).includes('{topic}')) assert.ok(text.includes('ร้านซอสพริกของแม่ "เผ็ด" <b>'), 'the learner\'s topic travels with every prompt');
          if (lesson.steps[i].taste) assert.match(text, /สีไม่ใช่ และ มีของเกินมา/);
          if (lesson.steps[i].who) assert.match(text, /สำหรับหัวหน้า/);
        }
        assert.ok(new Set(await step.locator('[data-ai]:visible').evaluateAll(nodes => nodes.map(n => n.dataset.ai))).size <= 1, 'instructions for one AI at a time');
        assert.ok(await overflow(page) <= 0, `${lesson.id} step ${i + 1} fits ${width}px`);
        await step.locator('.q-next').click();
        if (i === 0 && index === 0) { await page.reload(); assert.equal(await page.locator('#step-1').getAttribute('data-cleared'), 'true'); assert.equal(await page.locator('#step-2').getAttribute('open') !== null, true, 'reload resumes at step 2'); }
      }
      assert.equal(await page.locator('.q-save').isDisabled(), true);
      for (const box of await page.locator('.q-finish input').all()) await box.check();
      await page.locator('.q-save').click();
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('mc_course_journey_v1')));
      assert.equal(saved.lessons[lesson.id].done, true);
      await page.waitForFunction(id => (localStorage.getItem('mc_learn') || '').split(',').includes(id), lesson.id);
      if (index === 5) {
        const door = page.locator('#qDoor'); await door.waitFor({ state: 'visible' });
        assert.ok(await overflow(page) <= 0); await page.screenshot({ path: path.join(output, `door-${width}.png`) });
        await door.locator('[data-close]').click(); assert.equal(await door.isVisible(), false);
        assert.equal(await page.locator('.q-go').getAttribute('href'), '/classroom/dungeon/');
      } else {
        // The boss invitation waits for the third reward; it never covers unfinished work.
        if (index === 2) await page.locator('.mc-bi__later').click(); else assert.equal(await page.locator('.mc-bi').count(), 0);
        await page.locator('.q-go').click();
      }
    }
    await context.close(); pass(`${width}px: six lessons from first topic to the last reward`);
  }
  {
    const { context, page } = await open({ viewport: { width: 390, height: 844 } });
    await page.goto(`${base}/classroom/image-ai.html`); await page.evaluate(() => { window.__deny = true; document.execCommand = () => false; });
    await page.locator('#step-1 [data-copy]').click();
    await page.waitForFunction(() => getSelection().toString().includes('sauce.md')); pass('A blocked clipboard selects the prompt instead');
    for (const [from, to] of [['prompts.html?q=SOP', 'season-commands.html?q=SOP'], ['prompts.html?add=reel', 'season-commands.html?add=reel'], ['prompts.html#agent', 'season-agent.html#agent'], ['prompts.html#lessonTrailer', 'season-video.html#lessonTrailer']]) {
      await page.goto(`${base}/classroom/${from}`); await page.waitForURL(`${base}/classroom/${to}`);
    }
    pass('Old lesson 5 links still land on the right page'); await context.close();
  }
  {
    const { context, page } = await open({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
    await page.goto(`${base}/classroom/first-web.html`);
    assert.equal(await page.locator('.q-step[open]').count(), 3);
    assert.equal(await page.locator('.q-copy').first().isVisible(), false); assert.ok(await page.locator('.q-prompt').first().isVisible());
    pass('Every step reads without JavaScript'); await context.close();
  }
  {
    const { context, page } = await open({ viewport: { width: 390, height: 844 } }, () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError'); } }); });
    await page.goto(`${base}/classroom/clip-ai.html`); await page.locator('#step-1 .q-next').click();
    assert.equal(await page.locator('#step-2').getAttribute('open') !== null, true); pass('Private browsing can still walk through a lesson'); await context.close();
  }
  assert.deepEqual(errors, []); console.log('Proof: ' + output);
} finally { await browser.close(); server.close(); }
