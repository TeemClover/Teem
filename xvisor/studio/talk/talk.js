// Page wiring for the talking-clip trial. The work happens in mp4.js, listen.js, cutlist.js and cut.js.
import { openClip } from './mp4.js';
import { soundOnly, loudness, speech, snapCuts, phraseTimes } from './listen.js';
import { parseCutList, pace, askAi } from './cutlist.js';
import { canCut, cutClip } from './cut.js';
import { loadCaptionFont } from './caption.js';
import { graphemes } from '../engine/layout.js';
import { claimCheck } from '../engine/story.js';
import { downloadBlob } from '../engine/export.js';

const $ = id => document.getElementById(id);
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const say = (id, text) => { $(id).textContent = text; };
const show = (id, text) => { $(id).hidden = !text; $(id).textContent = text || ''; };

const WHY = {
  'no-webcodecs': 'เบราว์เซอร์นี้ตัดวิดีโอเองไม่ได้ ลองอัปเดตเครื่อง แล้วเปิดด้วย Safari หรือ Chrome รุ่นล่าสุด',
  codec: 'เบราว์เซอร์นี้เปิดวิดีโอแบบที่กล้องของพี่บันทึกไม่ได้ ลองเปิดหน้านี้ด้วยเบราว์เซอร์อื่นในเครื่อง',
  encoder: 'เครื่องนี้สร้างไฟล์วิดีโอในเบราว์เซอร์ไม่ได้ ให้ AI ตัดในแชตแทน',
  'not-mp4': 'ไฟล์นี้ไม่ใช่วิดีโอจากกล้องมือถือ (MP4 หรือ MOV) เลือกคลิปที่ถ่ายด้วยกล้องของเครื่องนะครับ',
  'no-index': 'ไฟล์นี้ไม่สมบูรณ์ ลองเลือกคลิปต้นฉบับอีกครั้ง',
  fragmented: 'ไฟล์นี้มาจากแอปอัดหน้าจอหรือดาวน์โหลดมา ยังตัดไม่ได้ ใช้คลิปที่ถ่ายด้วยกล้องแทน',
  'no-video': 'หาภาพในไฟล์นี้ไม่เจอ หรือเป็นวิดีโอแบบที่ยังรองรับไม่ได้'
};
const explain = e => WHY[e?.code || e?.why] || 'ตัดไม่สำเร็จ ลองปิดแอปอื่นแล้วลองใหม่ ถ้ายังไม่ได้ ใช้คลิปที่สั้นลง';

const state = { clip: null, support: null, spans: null, sound: null, cuts: [], out: null, report: {}, job: 0 };

$('clipInput').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  const job = ++state.job;
  Object.assign(state, { clip: null, spans: null, sound: null, cuts: [], out: null });
  for (const id of ['askPanel', 'cutPanel', 'result']) $(id).hidden = true;
  show('clipError', '');
  say('clipState', 'กำลังเปิดคลิป…');
  try {
    const began = performance.now(), clip = await openClip(file), support = await canCut(clip);
    if (job !== state.job) return;
    if (!support.ok) throw support;
    if (!clip.audio) throw { code: 'no-sound' };
    URL.revokeObjectURL($('source').src);
    $('source').src = URL.createObjectURL(file);
    const about = `${clock(clip.duration)} นาที · ${clip.width}×${clip.height}`;
    say('clipState', `${about} · กำลังฟังหาจุดพูด…`);
    const level = await loudness(clip, p => { if (job === state.job) say('clipState', `${about} · กำลังฟังหาจุดพูด ${Math.round(p * 100)}%`); });
    const sound = await soundOnly(clip);
    if (job !== state.job) return;
    Object.assign(state, { clip, support, spans: speech(level), sound });
    state.report = {
      browser: navigator.userAgent, clip: `${clip.width}x${clip.height} ${clip.video.codec} ${clip.video.hdr || 'sdr'} ${clip.duration.toFixed(1)}s ${(file.size / 1e6).toFixed(0)}MB`,
      listen: `${((performance.now() - began) / 1000).toFixed(1)}s`, spans: state.spans.length, encode: `${support.encode.codec} ${support.encode.width}x${support.encode.height}`
    };
    say('clipState', `${about} · พร้อมแล้ว`);
    say('soundBtn', `บันทึกไฟล์เสียง (${Math.max(0.1, sound.size / 1e6).toFixed(1)} MB)`);
    $('askPanel').hidden = false;
    readCuts();
  } catch (error) {
    if (job !== state.job) return;
    say('clipState', '');
    show('clipError', error?.code === 'no-sound' ? 'คลิปนี้ไม่มีเสียงพูดที่ใช้ได้' : explain(error));
    console.warn('talk: open', error);
  }
});

async function share(blob, name, status) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer:coarse)').matches) {
    try { await navigator.share({ files: [file] }); return; } catch (error) { if (error?.name === 'AbortError') return; }
  }
  downloadBlob(blob, name);
  say(status, 'บันทึกไว้ในโฟลเดอร์ดาวน์โหลดแล้ว');
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

$('soundBtn').addEventListener('click', () => share(state.sound, 'xvisor-talk-sound.m4a', 'askStatus'));
$('askBtn').addEventListener('click', async () => {
  const text = askAi(state.clip.duration), done = await copy(text);
  $('askText').hidden = done;
  $('askText').value = text;
  say('askStatus', done ? 'คัดลอกแล้ว วางในแชต AI พร้อมแนบไฟล์เสียง' : 'คัดลอกเองไม่ได้ แตะค้างในกล่องแล้วเลือกคัดลอก');
});

let typing = 0;
$('cutText').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(readCuts, 200); });

function readCuts() {
  const input = $('cutText').value;
  if (!state.clip) return;
  const { cuts, problems } = parseCutList(input, state.clip.duration);
  state.cuts = snapCuts(cuts, state.spans, state.clip.duration);
  show('cutProblems', problems.length ? `ข้ามไป ${problems.length} บรรทัด: ${problems.map(p => `“${p.line}” ${p.why}`).join(' · ')}`
    : input.trim() && !cuts.length ? 'ยังไม่เจอลำดับตัดในข้อความนี้ ให้ AI ตอบเป็นบรรทัด เช่น 0:03.2-0:07.8 คำที่พูด' : '');
  $('cutPanel').hidden = !cuts.length;
  drawCuts();
}

function drawCuts() {
  const list = $('cutList');
  list.replaceChildren(...state.cuts.map((cut, i) => {
    const li = document.createElement('li'), play = document.createElement('button'), body = document.createElement('p'), drop = document.createElement('button'), when = document.createElement('small');
    Object.assign(play, { type: 'button', className: 'round', textContent: '▶' });
    play.setAttribute('aria-label', `ฟังช่วงที่ ${i + 1}`);
    play.onclick = () => listenTo(cut);
    cut.text.split('*').forEach((part, k) => { const el = k % 2 ? document.createElement('mark') : document.createTextNode(''); el.textContent = part; body.append(el); });
    const odd = pace(cut) || cut.snapped.some(x => !x);
    when.textContent = `${clock(cut.start)}–${clock(cut.end)}${odd ? ' · ซับกับเสียงอาจไม่ตรง ลองฟังก่อน' : ''}`;
    when.className = odd ? 'late' : '';
    body.append(when);
    Object.assign(drop, { type: 'button', className: 'drop', textContent: '✕' });
    drop.setAttribute('aria-label', `เอาช่วงที่ ${i + 1} ออก`);
    drop.onclick = () => { state.cuts.splice(i, 1); drawCuts(); };
    li.append(play, body, drop);
    return li;
  }));
  const claims = claimCheck(state.cuts.map(c => c.text));
  show('claimWarn', claims.length ? `ตรวจคำก่อนโพสต์: ${claims.map(c => `“${c.word}” → ${c.fix}`).join(' · ')}` : '');
  say('cutTotal', `รวม ${Math.round(state.cuts.reduce((n, c) => n + c.end - c.start, 0))} วินาที · ${state.cuts.length} ช่วง`);
  $('cutBtn').disabled = !state.cuts.length;
}

let until = 0;
function listenTo(cut) { const v = $('source'); v.currentTime = cut.start; until = cut.end; v.play(); }
$('source').addEventListener('timeupdate', e => { if (until && e.target.currentTime >= until) { e.target.pause(); until = 0; } });

$('cutBtn').addEventListener('click', async () => {
  $('source').pause();
  $('cutBtn').disabled = true;
  $('result').hidden = true;
  show('cutError', '');
  $('cutProgress').hidden = false;
  say('cutState', 'กำลังตัด เปิดหน้านี้ค้างไว้นะครับ');
  let lock = null;
  try {
    lock = await navigator.wakeLock?.request('screen').catch(() => null);
    await loadCaptionFont();
    const cuts = state.cuts.map(c => ({ ...c, captions: phraseTimes(c, state.spans, s => graphemes(s.replace(/[\s*]/g, ''))) }));
    const out = await cutClip(state.clip, cuts, { support: state.support, onProgress: p => { $('cutProgress').value = p; } });
    state.out = out;
    state.report.cut = `${out.duration.toFixed(1)}s of clip in ${out.seconds.toFixed(1)}s, ${(out.blob.size / 1e6).toFixed(1)}MB, ${cuts.length} pieces`;
    URL.revokeObjectURL($('resultVideo').src);
    $('resultVideo').src = URL.createObjectURL(out.blob);
    $('result').hidden = false;
    say('cutState', `เสร็จแล้ว ${Math.round(out.duration)} วินาที ใช้เวลา ${Math.max(1, Math.round(out.seconds))} วินาที`);
  } catch (error) {
    say('cutState', '');
    show('cutError', explain(error));
    state.report.error = `${error?.name || ''} ${error?.message || error}`;
    console.warn('talk: cut', error);
  } finally {
    lock?.release?.();
    $('cutProgress').hidden = true;
    $('cutBtn').disabled = false;
  }
});

$('saveBtn').addEventListener('click', () => share(state.out.blob, 'xvisor-talk.mp4', 'saveStatus'));
$('reportBtn').addEventListener('click', async () => say('saveStatus', await copy(JSON.stringify(state.report, null, 1)) ? 'คัดลอกผลวัดแล้ว' : 'คัดลอกไม่ได้ในเบราว์เซอร์นี้'));
window.__talk = state;
