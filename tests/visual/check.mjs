// Run with Node 22 and a local install of Chrome. The profile only visits the isolated fixture.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { env } from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
/* global WebSocket, console, fetch */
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
const browser = spawn(env.CHROME_PATH || 'google-chrome', [
  '--headless', '--disable-gpu', '--disable-background-networking', '--no-first-run',
  '--user-data-dir=' + dir, '--remote-debugging-port=0', 'about:blank',
], { stdio:['ignore','ignore','pipe'] });
let diagnostics = '';
browser.stderr.on('data', data => { diagnostics += data.toString(); });
browser.on('error', error => { diagnostics = error.message; });

async function connect() {
  let port;
  for (let i=0; i<80 && !port; i++) {
    await sleep(100);
    port = await readFile(join(dir,'DevToolsActivePort'),'utf8').then(t=>t.split('\n')[0]).catch(()=>null);
  }
  if (!port) throw new Error(diagnostics.slice(0,600) || 'No Chrome executable');
  const pages = await fetch('http://127.0.0.1:'+port+'/json/list').then(res=>res.json());
  const page = pages.find(p=>p.type === 'page' && p.url === 'about:blank');
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{ socket.onopen=ok; socket.onerror=fail; });
  let id = 0;
  const waiting = new Map();
  const exceptions = [];
  socket.onmessage = ({ data }) => {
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
  };
  function send(method, params = {}) {
    return new Promise((ok, fail) => {
      waiting.set(++id,{ok,fail});
      socket.send(JSON.stringify({id,method,params}));
    });
  }
  return { send, exceptions, socket };
}

const cases = [
  ['play',390,844], ['play',1100,700], ['learn',320,640], ['galaxy',390,844],
  ['galaxy',1100,700], ['planet',390,844], ['launch',390,844], ['pause',740,360],
];
try {
  const {send,exceptions,socket} = await connect();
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
    const report = await send('Runtime.evaluate',{expression:`JSON.stringify({
      w:innerWidth, h:innerHeight, scene:document.querySelector('canvas')?.className,
      heading:document.body.innerText.slice(0,120), overflow:document.documentElement.scrollWidth>innerWidth
    })`});
    console.log('VISUAL',view,width,ok,report.result.value,exceptions.slice(0,1));
    if (!ok || exceptions.length || JSON.parse(report.result.value).overflow) failures++;
    exceptions.length=0;
    const { data } = await send('Page.captureScreenshot',{format:'jpeg',quality:81});
    await writeFile(join(dir,view+width+'.jpg'),data,'base64');
    if (env.VISUAL_LOG === 'fixture') {
      for (const chunk of data.match(/.{1,4096}/g)) console.log('FRAME-'+view+width+' '+chunk);
    }
  }
  socket.close();
  console.log('VISUAL screenshots',dir);
  if (failures) throw new Error(failures+' failed visual checks');
} finally {
  browser.kill();
  await server.close();
}
