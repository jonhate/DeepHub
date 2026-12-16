// 极简 CDP 求值器：node tools/cdp-eval.mjs <wsUrl> <exprFile>
// 从文件读表达式（避免 Windows/MSYS 的引号地狱），走 Runtime.evaluate，打印 JSON 结果。
import { readFileSync } from 'node:fs';

const wsUrl = process.argv[2];
const exprFile = process.argv[3];
const expr = readFileSync(exprFile, 'utf8');

const ws = new WebSocket(wsUrl);
let id = 0;
const pending = new Map();

function send(method, params) {
  const mid = ++id;
  ws.send(JSON.stringify({ id: mid, method, params }));
  return new Promise((res, rej) => pending.set(mid, { res, rej }));
}

ws.addEventListener('message', (ev) => {
  let msg;
  try { msg = JSON.parse(ev.data); } catch { return; }
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) p.rej(new Error(JSON.stringify(msg.error)));
    else p.res(msg.result);
  }
});

ws.addEventListener('open', async () => {
  try {
    await send('Runtime.enable', {});
    const r = await send('Runtime.evaluate', {
      expression: expr,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
      includeCommandLineAPI: true,
    });
    const out = { ok: true, result: r.result?.value ?? null, type: r.result?.type };
    if (r.exceptionDetails) out.exception = r.exceptionDetails.exception?.description || r.exceptionDetails.text;
    console.log(JSON.stringify(out, null, 2));
  } catch (e) {
    console.log(JSON.stringify({ ok: false, error: String(e) }, null, 2));
  } finally {
    ws.close();
    process.exit(0);
  }
});

ws.addEventListener('error', (e) => {
  console.log(JSON.stringify({ ok: false, error: 'ws error: ' + (e.message || String(e)) }));
  process.exit(1);
});
setTimeout(() => { console.log(JSON.stringify({ ok: false, error: 'timeout' })); process.exit(2); }, 30000);
