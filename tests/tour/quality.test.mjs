import test from 'node:test';
import assert from 'node:assert/strict';
import {createGovernor, updateGovernor, pixelRatio} from '../../tour/quality.js';

test('light mode reacts to sustained slow frames, including devices slower than 4 fps', () => {
  for (const dt of [1 / 30, 0.3]) {
    const g = createGovernor();
    for (let t = 0; t < 5; t += dt) updateGovernor(g, dt);
    assert.equal(g.level, 3);
  }
});
test('an isolated hitch does not lower quality, recovery requires sustained fast frames', () => {
  const g = createGovernor(); updateGovernor(g, 0.1);
  for (let i = 0; i < 120; i++) updateGovernor(g, 1 / 60);
  assert.equal(g.level, 2);
  g.level = 3; g.cooldown = 0; g.wait = 10; // as after a slow spell
  for (let i = 0; i < 5; i++) {
    for (let k = 0; k < 120; k++) updateGovernor(g, 1 / 60);
    updateGovernor(g, 0.1);
  }
  assert.equal(g.level, 3, 'short fast intervals must not add up across hitches');
  for (let i = 0; i < 1200; i++) updateGovernor(g, 1 / 60);
  assert.equal(g.level, 2, 'only one step up before the recovery cooldown');
});
test('high-DPI desktop and phone buffers stay within a bounded pixel budget', () => {
  for (const [width, height, mobile] of [[3840,2160,false],[393,852,true],[1280,800,false]]) {
    const at = level => width*height*pixelRatio({width,height,mobile,level,dpr:3})**2;
    assert.ok(at(0) <= (mobile?1_400_000:5_200_000)+1);
    assert.ok(at(createGovernor(mobile).level) <= (mobile?700_000:1_800_000)+1, 'every visit starts light');
  }
});

test('light mode lowers the pixel workload on sustained slow frames without rebuilding', () => {
  const g=createGovernor(),device={width:1280,height:800,dpr:2,mobile:false};
  const before=pixelRatio({...device,level:g.level});
  for(let i=0;i<150;i++)updateGovernor(g,1/30);
  const after=pixelRatio({...device,level:g.level});
  assert.ok(after<before);assert.ok(before<=1.1);
});

test('phones gain detail at faster levels without exceeding the mobile pixel budget', () => {
  const phone = {width:390, height:844, mobile:true, dpr:3};
  const levels = [0,1,2,3].map(level => pixelRatio({...phone, level}));
  assert.deepEqual(levels, [2,1.6,1.1,.75]);
  assert.ok(levels[0]**2 * phone.width * phone.height <= 1_400_000);
  assert.equal(pixelRatio({...phone,dpr:1,level:0}),1);
});

test('a fast device is sharp within ten seconds; one that cannot keep up goes back and is left alone', () => {
  const run = (g, dt, seconds) => { let steps = 0; for (let t = 0; t < seconds; t += dt) if (updateGovernor(g, dt)) steps++; return steps; };
  const fast = createGovernor(); run(fast, 1 / 60, 10);
  assert.equal(fast.level, 0);
  assert.equal(run(fast, 1 / 60, 60), 0, 'and then it stays');
  const weak = createGovernor(); run(weak, 1 / 60, 4);
  assert.equal(weak.level, 1);
  run(weak, 1 / 30, 1.2); assert.equal(weak.level, 2);
  assert.equal(run(weak, 1 / 60, 300), 0, 'the level that was too heavy is not tried again');
  assert.equal(weak.level, 2);
});

test('one long hitch while a room arrives does not cost sharpness', () => {
  const g = createGovernor(); for (let i = 0; i < 600; i++) updateGovernor(g, 1 / 60);
  updateGovernor(g, 0.4); for (let i = 0; i < 120; i++) updateGovernor(g, 1 / 60);
  assert.equal(g.level, 0);
});
