// Run with Node 22 and a local install of Chrome. The profile only visits the isolated fixture.
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { env, platform } from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
/* global console, setTimeout, clearTimeout */
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const dir = await mkdtemp(join(tmpdir(), 'wordrush-preview-'));
const server = await createServer({
  configFile:false, envDir:false, plugins:[react()], resolve:{alias:{'@':resolve('src')}},
  server:{host:'127.0.0.1', port:0, hmr:false},
  define:{'import.meta.env.VITE_APP_VERSION':'"visual-test"',
    'import.meta.env.VITE_SUPABASE_URL':'"https://placeholder.supabase.co"',
    'import.meta.env.VITE_SUPABASE_ANON_KEY':'"placeholder"'},
});
await server.listen();
const chrome = env.CHROME_PATH || (platform === 'win32'
  ? join(env.ProgramFiles || 'C:\\Program Files','Google','Chrome','Application','chrome.exe')
  : platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const profile = join(dir,'profile');
const browser = spawn(chrome, [
  '--headless', '--disable-gpu', '--disable-background-networking', '--no-first-run',
  '--user-data-dir=' + profile, '--remote-debugging-pipe', 'about:blank',
], { stdio:['ignore','ignore','pipe','pipe','pipe'] });
const closed = new Promise(done => browser.once('close', done));
let diagnostics = '';
browser.stderr.on('data', data => { diagnostics += data.toString(); });
browser.on('error', error => { diagnostics = error.message; });

function connect() {
  const input = browser.stdio[3];
  const output = browser.stdio[4];
  let sessionId;
  let id = 0;
  const waiting = new Map();
  const exceptions = [];
  let buffer = '';
  output.setEncoding('utf8');
  output.on('data', chunk => {
    const messages = (buffer + chunk).split('\0');
    buffer = messages.pop();
    messages.forEach(accept);
  });
  function accept(data) {
    const msg = JSON.parse(data);
    if (msg.method === 'Runtime.exceptionThrown') {
      const problem = msg.params.exceptionDetails;
      exceptions.push(problem.exception?.description || problem.text);
    }
    const job = waiting.get(msg.id);
    if (!job) return;
    waiting.delete(msg.id);
    if (msg.error) job.fail(new Error(msg.error.message));
    else job.ok(msg.result);
  }
  function send(method, params = {}) {
    return new Promise((ok, fail) => {
      const key = ++id;
      const timer = setTimeout(() => {
        waiting.delete(key);
        fail(new Error(method+' timed out. '+diagnostics.slice(-900)));
      }, method === 'Target.createTarget' ? 45000 : 15000);
      waiting.set(key,{
        ok(result) {clearTimeout(timer); ok(result);},
        fail(error) {clearTimeout(timer); fail(error);},
      });
      input.write(JSON.stringify({id:key,method,params,sessionId})+'\0');
    });
  }
  return { send, exceptions, async start() {
    const {targetId} = await send('Target.createTarget',{url:'about:blank'});
    sessionId = (await send('Target.attachToTarget',{targetId,flatten:true})).sessionId;
  } };
}

const cases = [
  ['review',320,640], ['review',390,844], ['review',1100,800],
  ['play',390,844], ['play',1100,700], ['learn',320,640], ['galaxy',390,844],
  ['galaxy',1100,700], ['planet',390,844], ['pause',740,360],
  ['context',740,360],
  ['dense',390,844], ['dense',1232,960], ['settings',390,844], ['sliders',1100,800],
  ['settings',320,640], ['sliders',320,640], ['export',390,844], ['toasts',320,640], ['toasts',1100,700],
  // Launch clicks save the chosen difficulty in this temporary profile.
  ['launch',390,844], ['launch',320,640],
  ['duel',390,844], ['duel',320,640], ['duel',740,360], ['duel',1100,700], ['duel4',390,844], ['duel4',740,360], ['duel4',1100,700], ['duel4wrong',390,844],
  // Last, because they switch the hint on in the shared profile.
  ['hint',390,844], ['hint',1100,700], ['hint',740,360], ['hintfull',320,640], ['hintfull',1100,700],
  ['hintread',390,844], ['hintread',320,640], ['hintread',740,360], ['hintread',1100,700],
];
try {
  await new Promise((ok, fail) => {
    browser.once('spawn', ok);
    browser.once('error', fail);
  });
  const {send,exceptions,start} = connect();
  await start();
  await send('Runtime.enable');
  let failures = 0;
  for (const [view,width,height] of cases) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    const url = server.resolvedUrls.local[0]+'tests/visual/index.html?'+view;
    await send('Page.navigate',{url});
    let ok = false;
    for (let i=0; i<95; i++) {
      await sleep(150);
      if (exceptions.length) break;
      const result = await send('Runtime.evaluate',{expression:"document.body?.dataset.ready === 'yes'"}).catch(()=>null);
      if (result?.result?.value === true) {ok=true;break;}
    }
    const selector = ({review:'.flight-results .restart-button:last-child',galaxy:'.orbit-select',planet:'.galaxy-planet-canvas',dense:'.galaxy-planet-canvas',
      settings:'dialog[open] .settings-save',sliders:'.gameplay-settings .preset-buttons',export:'.export-info',
      launch:'.launch-button.primary',pause:'.pause-overlay .restart-button',
      toasts:'.toast-error',context:'.context-pause-content'})[view] ?? '.game-canvas';
    const report = await send('Runtime.evaluate',{expression:`JSON.stringify({
      w:innerWidth, h:innerHeight, scene:document.querySelector('canvas')?.className,
      heading:document.body.innerText.slice(0,120),
      valid:[document.querySelector('${selector}'), ...document.querySelectorAll('.preset-button, .settings-modal > .settings-actions button')].every(node=>{
        if (!node) return false;
        const r=node.getBoundingClientRect();
        return r.width>0 && r.height>0 && r.top>=0 && r.left>=0 && r.bottom<=innerHeight+1 &&
          r.right<=innerWidth+1 && node.scrollWidth<=node.clientWidth+1;
      }), overflow:document.documentElement.scrollWidth>innerWidth
    })`});
    console.log('VISUAL',view,width,ok,report.result.value,exceptions.slice(0,1));
    const result = JSON.parse(report.result.value);
    if (!ok || exceptions.length || !result.valid || result.overflow) failures++;
    exceptions.length=0;
    const { data } = await send('Page.captureScreenshot',{format:'jpeg',quality:81});
    await writeFile(join(dir,view+width+'.jpg'),data,'base64');
    const evaluate = async expression => (await send('Runtime.evaluate',{expression})).result.value;
    if (view === 'hintread') {
      // Fly from the base through both groups. Each stop reads what the ship touches.
      const stops = [['base',width/2,height-75],['solution',width/2-40,height-255],['decoy',width/2-30,175]];
      for (const [name,x,y] of stops) {
        await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y:Math.max(100,y)});
        await evaluate("window.dispatchEvent(new Event('advance-orbit'))");
        const snap = await send('Page.captureScreenshot',{format:'jpeg',quality:85});
        await writeFile(join(dir,'read-'+name+width+'.jpg'),snap.data,'base64');
      }
      if (exceptions.length) failures++;
    }
    if (view === 'review') {
      await evaluate("document.querySelector('.fr-toggle').click()");
      await sleep(100);
      const open = await evaluate(`(() => {
        const list = document.querySelector('.fr-scroll').getBoundingClientRect();
        return list.height > 60 && document.documentElement.scrollWidth <= innerWidth;
      })()`);
      console.log('VISUAL review details',width,open);
      if (!open) failures++;
      const shot = await send('Page.captureScreenshot',{format:'jpeg',quality:81});
      await writeFile(join(dir,'details'+width+'.jpg'),shot.data,'base64');
      const filtered = await evaluate(`(() => {
        document.querySelector('.fr-tools button').click();
        return document.querySelectorAll('.fr-scroll details').length;
      })()`);
      await sleep(100);
      if (filtered !== 5 || await evaluate("document.querySelectorAll('.fr-scroll details').length") !== 1) failures++;
    }
    if (view === 'toasts' || view === 'launch') {
      if (view === 'launch') {
        await evaluate("document.querySelector('.mode-toggle-btn').click()");
        await sleep(250);
        await evaluate("document.querySelector('.preset-button.easy').click()");
        await sleep(370);
      }
      const valid = await evaluate(`(() => {
        const toasts = [...document.querySelectorAll('.toast')];
        const launch = '${view}' === 'launch';
        if (launch && !document.querySelector('.toast-info')?.textContent.includes('Easy')) return false;
        if (matchMedia('(prefers-reduced-motion: no-preference)').matches) {
          const ring = document.querySelector('.toast-countdown');
          const style = getComputedStyle(ring);
          const offset = parseFloat(style.strokeDashoffset);
          if (!(offset > 0 && offset < 100)) return [style.strokeDashoffset,style.animationName,style.animationDuration,style.animationPlayState].join(' ');
        }
        if (!launch && !document.querySelector('.toast-error [role=alert]')) return false;
        let edge = 0;
        return toasts.length === (launch ? 1 : 3) && toasts.every(node => {
          const r = node.getBoundingClientRect();
          const fits = r.left >= 0 && r.right <= innerWidth && r.top >= edge && r.bottom <= innerHeight &&
            node.scrollWidth <= node.clientWidth + 1 && !/[✅⚠❌]/.test(node.textContent);
          edge = r.bottom;
          return fits;
        });
      })()`);
      console.log('VISUAL toast',view,width,valid);
      if (valid !== true) failures++;
      const snap = await send('Page.captureScreenshot',{format:'jpeg',quality:85});
      await writeFile(join(dir,'feedback-'+view+width+'.jpg'),snap.data,'base64');
      if (view === 'launch' && width === 390) {
        // With keyboard focus the clock pauses, then resumes for the remaining time.
        await evaluate("document.querySelector('.toast-close')?.focus()");
        await sleep(3050);
        const held = await evaluate("document.querySelector('.toast')?.dataset.paused === 'true'");
        await evaluate("document.querySelector('.toast-close')?.blur()");
        await sleep(3000);
        const expired = await evaluate("!document.querySelector('.toast')");
        console.log('VISUAL toast clock',held,expired);
        if (!held || !expired) failures++;
      } else {
        await evaluate("document.querySelector('.toast-close')?.click()");
        await sleep(100);
        if (await evaluate("document.querySelectorAll('.toast').length") !== (view === 'launch' ? 0 : 2)) failures++;
      }
    }
    if (view === 'settings' && width === 390) {
      const click = selector => evaluate(`document.querySelector('${selector}').click()`);
      for (const [index,mode] of [[1,'Lernmodus'],[2,'Shooter']]) {
        await click('.mode-options button:nth-child('+index+')');
        await sleep(50);
        await click('.settings-save');
        await sleep(120);
        const closed = await evaluate("!document.querySelector('dialog[open]')");
        await click('.settings-icon-button');
        await sleep(120);
        const saved = await evaluate("document.querySelector('.mode-options button[aria-pressed=true]')?.textContent");
        console.log('VISUAL settings saved',mode,saved,closed);
        if (!closed || saved !== mode) failures++;
      }
    }
    if (view === 'galaxy') {
      const advance = () => evaluate("window.dispatchEvent(new Event('advance-orbit'))");
      const touch = (type,points) => send('Input.dispatchTouchEvent',{type,touchPoints:points});
      const choose = () => evaluate("document.querySelector('.orbit-select').click(); document.body.dataset.selected");
      const initial = await choose();
      await evaluate("delete document.body.dataset.selected");
      const x = Math.round(width * 0.55), y = Math.round(height * 0.45);
      await send('Input.dispatchMouseEvent',{type:'mousePressed',x:x+115,y,button:'left',buttons:1,clickCount:1});
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y,button:'left',buttons:1});
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',buttons:0,clickCount:1});
      await advance();
      const accidental = await evaluate("document.body.dataset.selected");
      const dragged = await choose();
      await send('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:125});
      await sleep(100);
      await advance();
      const wheel = await choose();
      await evaluate("document.querySelector('.orbit-turn button').click()");
      await advance();
      const back = await choose();
      console.log('VISUAL controls',width,JSON.stringify({initial,accidental,dragged,wheel,back}));
      if (initial !== 'topic0' || accidental || dragged === initial || dragged === wheel || back !== dragged) failures++;
      if (width === 390) {
        await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
        await evaluate("delete document.body.dataset.selected");
        await touch('touchStart',[{x,y:y+100}]);
        await touch('touchMove',[{x,y}]);
        await sleep(55);
        await touch('touchEnd',[]);
        await sleep(90);
        await advance();
        const opened = await evaluate("document.body.dataset.selected");
        const swiped = await choose();
        await evaluate("delete document.body.dataset.selected");
        await touch('touchStart',[{x,y}]);
        await touch('touchEnd',[]);
        await sleep(90);
        await send('Emulation.setTouchEmulationEnabled',{enabled:false});
        const tapped = await evaluate("document.body.dataset.selected");
        console.log('VISUAL touch',JSON.stringify({swiped,tapped,opened}));
        if (opened || swiped === back || tapped !== swiped) failures++;
      }
      // Drill down as a guest. Neither the bars nor cancel may start a game.
      const press = async selector => {
        for (let i=0; i<45; i++) {
          const found = await evaluate(`(() => {
            const button=document.querySelector('${selector}');
            if (!button || button.disabled) return false;
            button.click();
            return true;
          })()`);
          if (found) { await sleep(45); return; }
          await sleep(80);
        }
        throw new Error('Missing button '+selector);
      };
      await press('[aria-label="Ansicht"] button:last-child');
      for (const name of ['Psychopathologischer Befund','Wahrnehmung','Level 1','Störungen der Wahrnehmung']) {
        await press('dialog button[aria-label^="'+name+' ·"]');
      }
      await press('.launch-button.cancel');
      await press('dialog button[aria-label^="Störungen der Wahrnehmung ·"]');
      const startedEarly = await evaluate("document.body.dataset.launch");
      await press('.launch-button.primary');
      const single = await evaluate("document.body.dataset.launch");
      await press('.launch-button.cancel');
      await press('dialog button[aria-label="Level spielen"]');
      await press('.launch-button.primary');
      const level = await evaluate("document.body.dataset.launch");
      console.log('VISUAL progress',width,single,level);
      if (startedEarly || single !== '["topic0","c0","c0-0",null]' ||
          level !== '["topic0","c0",null,1]' || exceptions.length) failures++;
      if (width === 390) {
        await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
        await evaluate("delete document.body.dataset.launch");
        const swipe = async (x, dx, dy=0, finish='touchEnd') => {
          await touch('touchStart',[{x,y:520}]);
          await touch('touchMove',[{x:x+dx,y:520+dy}]);
          await touch(finish,[]);
          await sleep(80);
        };
        const expectView = async selector => {
          const ok = await evaluate(`!!document.querySelector('${selector}') &&
            !document.querySelector('.launch-overlay') && !document.body.dataset.launch`);
          if (!ok) throw new Error('Unexpected statistics navigation, expected '+selector);
        };
        const rounds = 'dialog button[aria-label="Level spielen"]';
        await swipe(6,110); // Dismiss only the start dialog.
        await expectView(rounds);
        await swipe(115,130);
        await swipe(20,35);
        await swipe(8,115,0,'touchCancel');
        await swipe(23,75,-160);
        await expectView(rounds);
        await swipe(22,120,8);
        await expectView('dialog button[aria-label="Mond spielen"]');
        await swipe(5,100);
        await expectView('dialog button[aria-label^="Wahrnehmung ·"]');
        await swipe(18,115);
        await expectView('dialog button[aria-label^="Psychopathologischer Befund ·"]');
        await swipe(8,100);
        await sleep(460);
        if (await evaluate("!!document.querySelector('dialog[open]')") || exceptions.length) failures++;
        await send('Emulation.setTouchEmulationEnabled',{enabled:false});
        console.log('VISUAL statistics edge swipe',width);
      }
    }
  }
  console.log('VISUAL screenshots',dir);
  if (failures) throw new Error(failures+' failed visual checks');
} finally {
  browser.kill();
  await server.close();
  await closed;
  await rm(profile, {recursive:true, force:true, maxRetries:3});
}
