import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { validateEvent } from '../api/_lib/share-stat.js';
import { off } from './room-map.js';

test('aggregate room counters exclude referrals, scores, free text and device IDs', () => {
  const base = {kind:'room',page:'xircle',target:'ep4'};
  assert.deepEqual(validateEvent(base), {...base, ref:'',visitor:''});
  for (const extra of [{page:'share'},{page:'routinex'},{target:'buy'},{target:'ep10'},{target:'constructor'},
    {ref:'MEMBER'},{score:4},{message:'private'},{vid:'browser1'}]) assert.equal(validateEvent({...base,...extra}),null);
  assert.ok(validateEvent({...base,page:'routinex',target:'visit28'}));
  assert.ok(validateEvent({...base,kind:'click',target:'buy'}));
});

test('carry an explicit ref only to room URLs and omit cookies and referer on new metrics', () => {
  const calls = [], origin = 'https://www.myclover.com';
  const anchors = ['/routinex/start/#day7','/xircle/?ep=4','/xircle/?ref=OTHER','/unrelated/','//other.test/xircle/']
    .map(value => ({ href:new URL(value,origin).href, getAttribute:()=>value }));
  const ctx = {URL,URLSearchParams,location:new URL(origin+'/xircle/?ref=CODE&ep=4'),navigator:{},
    document:{querySelectorAll:()=>anchors,addEventListener(){}},fetch:async (url,opts)=>calls.push([url,opts])};
  ctx.window=ctx;
  for(const name of ['ref.js','rooms.js']) runInNewContext(readFileSync(new URL(name,import.meta.url),'utf8'),ctx);
  assert.deepEqual(anchors.map(a=>a.href),['/routinex/start/?ref=CODE#day7','/xircle/?ep=4&ref=CODE',
    origin+'/xircle/?ref=OTHER',origin+'/unrelated/','https://other.test/xircle/']);
  const [url,opts]=calls[0];
  assert.equal(url,'/api/share-stat');
  assert.equal(opts.credentials,'omit');
  assert.equal(opts.referrerPolicy,'no-referrer');
  assert.deepEqual(JSON.parse(opts.body),{kind:'room',page:'xircle',target:'open'});
});

test('a staff device sends no share or room numbers, but its links still carry the referral', () => {
  const run = localStorage => {
    const calls = [], origin = 'https://www.myclover.com';
    const link = {href:origin+'/routinex/start/',getAttribute:()=>'/routinex/start/'};
    const ctx = {URL,URLSearchParams,location:new URL(origin+'/xircle/?ref=CODE'),navigator:{},localStorage,
      document:{querySelectorAll:()=>[link],addEventListener(){}},fetch:async url=>calls.push(url)};
    ctx.window=ctx;
    for(const name of ['ref.js','rooms.js']) runInNewContext(readFileSync(new URL(name,import.meta.url),'utf8'),ctx);
    ctx.MyCloverShare.track('click','xircle','buy','CODE');
    return {calls:calls.length,href:link.href,buy:ctx.MyCloverShare.buyUrl('CODE')};
  };
  const store = on => ({getItem:key=>key===off && on ? '1' : null,setItem(){}});
  const same = {href:'/routinex/start/?ref=CODE',buy:'https://buy.xircle.health/?ref=CODE&openExternalBrowser=1'};
  assert.deepEqual(run(store(true)),{calls:0,...same});
  assert.deepEqual(run(store(false)),{calls:2,...same});
  assert.deepEqual(run({getItem(){throw new Error('blocked');}}),{calls:2,...same});
});
