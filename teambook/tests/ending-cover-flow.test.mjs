import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const source = path => readFileSync(join(ROOT, path), 'utf8');

test('/p keeps manual ending-cover upload reachable beside generated art', () => {
  const page = source('p/index.html');
  const gameplay = source('_shared/v12-gameplay.js');

  assert.match(page, /id="endingCoverUpload"[\s\S]*อัปโหลดภาพฉากจบ/);
  assert.match(page, /attachTarget = 'cover'/);
  assert.match(page, /applyEndingCover\([\s\S]*image: \{ data: shrunk\.base64/);
  assert.match(gameplay, /id="tb12UploadEndingCover"[\s\S]*อัปโหลดภาพปกเอง/);
  assert.match(gameplay, /document\.getElementById\('endingCoverUpload'\)/);
  assert.doesNotMatch(gameplay, /legacyCover\.hidden\s*=/);
});

test('Ending image engine falls back to Vercel AI Gateway with OIDC', () => {
  const engine = source('api/_lib/ending-engine.js');
  const requests = source('_shared/ending-image-request.js');
  const health = source('api/health.js');
  const vercel = JSON.parse(source('vercel.json'));

  assert.match(engine, /getVercelOidcToken/);
  assert.match(engine, /process\.env\.AI_GATEWAY_API_KEY \|\| process\.env\.VERCEL_OIDC_TOKEN/);
  assert.match(requests, /https:\/\/ai-gateway\.vercel\.sh\/v1\/images\/generations/);
  assert.match(requests, /openai\/gpt-image-2/);
  assert.match(requests, /response_format: 'b64_json'/);
  assert.match(engine, /Promise\.all\(briefs\.map\(brief => providerImage/);
  assert.match(health, /oidcConfigured = !!await getVercelOidcToken\(\)/);
  assert.match(health, /endingImageConfigured:[\s\S]*oidcConfigured/);
  assert.equal(vercel.functions['api/teambook-ending.js'].maxDuration, 300);
});

test('Ending character directions use the final canonical cast and visual references', () => {
  const engine = source('api/_lib/ending-engine.js');
  const requests = source('_shared/ending-image-request.js');
  assert.match(engine, /buildFinalCastSnapshot\(rebuilt\.state\.party\)/);
  assert.match(engine, /absoluteCastReferences\(finalCastReferences\(cast\)\)/);
  assert.match(engine, /brief\.direction === 'objects' \? \[\] : castReferences/);
  assert.match(engine, /buildGatewayReferenceRequest/);
  assert.match(requests, /google\/gemini-3\.1-flash-image-preview/);
  assert.match(requests, /modalities: \['text', 'image'\]/);
});

test('manual cover upload remains lead-only and terminal-only in canonical /p renderer', () => {
  const page = source('p/index.html');
  assert.match(page, /const isLead = p\.members\.some\([\s\S]*member\.role === 'lead'/);
  assert.match(page, /const finished = \['COMPLETED', 'DISSOLVED'\]/);
  assert.match(page, /panel\.hidden = !\(isLead && finished\)/);
  assert.match(page, /manageParty\(code, 'change_cover', \{ coverType: 'image'/);
});
