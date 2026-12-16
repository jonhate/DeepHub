// CDP 批量执行器：node tools/cdp-batch.mjs <wsUrl> <stepsJsonFile>
// steps 支持：
//   {"eval": "expr", "label": "..."}       -> Runtime.evaluate（返回已序列化）
//   {"method": "...", "params": {...}}     -> 原样发 CDP 命令
//   {"sleep": 500}                         -> 等待
//   {"clickText": "Send"}                   -> 按可见文本点按钮（走真实鼠标事件）
//   {"clickSel": "css", "label": "..."}     -> 按选择器点元素中心（真实鼠标事件）
//   {"typeInto": "css", "text": "..."}      -> 点中元素后 Input.insertText（真实输入事件）
//   {"key": "Escape"}                       -> 发一次真实按键
// 所有结果按顺序收集，最后一次性打印 JSON 数组。
import { readFileSync } from 'node:fs';

const wsUrl = process.argv[2];
const stepsFile = process.argv[3];
const steps = JSON.parse(readFileSync(stepsFile, 'utf8'));

const ws = new WebSocket(wsUrl);
let id = 0;
const pending = new Map();
const out = [];

function send(method, params = {}) {
  const mid = ++id;
  ws.send(JSON.stringify({ id: mid, method, params }));
  return new Promise((res, rej) => pending.set(mid, { res, rej }));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

async function evaluate(expr) {
  const r = await send('Runtime.evaluate', {
    expression: expr, awaitPromise: true, returnByValue: true, userGesture: true,
  });
  if (r.exceptionDetails) return { exception: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result?.value ?? null;
}

async function rectOf(sel) {
  const v = await evaluate(`(() => { const e = ${sel}; if (!e) return null; const r = e.getBoundingClientRect(); return {x: r.x + r.width/2, y: r.y + r.height/2, w: r.width, h: r.height, tag: e.tagName}; })()`);
  return v;
}

async function clickAt(x, y) {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1, buttons: 1 });
  await sleep(40);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1, buttons: 0 });
}

async function realClick(selExpr, label) {
  const r = await rectOf(selExpr);
  if (!r) { out.push({ step: label, error: 'element not found' }); return null; }
  if (r.w < 2 || r.h < 2) { out.push({ step: label, error: 'zero size', rect: r }); return null; }
  await clickAt(r.x, r.y);
  out.push({ step: label, clicked: { x: Math.round(r.x), y: Math.round(r.y), tag: r.tag } });
  return r;
}

ws.addEventListener('open', async () => {
  try {
    await send('Runtime.enable', {});
    await send('Page.enable', {});
    for (const s of steps) {
      if (s.sleep) { await sleep(s.sleep); continue; }
      if (s.eval) out.push({ step: s.label || 'eval', value: await evaluate(s.eval) });
      else if (s.method) out.push({ step: s.label || s.method, value: await send(s.method, s.params || {}) });
      else if (s.clickSel) await realClick(s.clickSel, s.label || s.clickSel);
      else if (s.clickText) {
        const sel = `[...document.querySelectorAll('button,[role="button"]')].find(e => (e.innerText||'').trim() === ${JSON.stringify(s.clickText)})`;
        await realClick(sel, s.label || 'clickText:' + s.clickText);
      } else if (s.typeInto) {
        const r = await realClick(s.typeInto, 'focus:' + (s.label || s.typeInto));
        if (r) {
          if (s.clear) { await evaluate(`(() => { const e = ${s.typeInto}; if (e && 'value' in e) { e.focus(); e.select && e.select(); return true; } return false; })()`); await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 }); }
          await send('Input.insertText', { text: s.text });
          const after = await evaluate(`(() => { const e = ${s.typeInto}; return e ? (e.value ?? e.innerText ?? '') : null; })()`);
          out.push({ step: 'typed into ' + (s.label || s.typeInto), value: after });
        }
      } else if (s.key) {
        const codes = { Escape: 27, Enter: 13, Backspace: 8 };
        const vk = codes[s.key] || 0;
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: s.key, code: s.key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
        await sleep(30);
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: s.key, code: s.key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
        out.push({ step: 'key:' + s.key, value: true });
      }
    }
  } catch (e) {
    out.push({ step: 'FATAL', error: String(e) });
  } finally {
    console.log(JSON.stringify(out, null, 2));
    ws.close();
    process.exit(0);
  }
});

ws.addEventListener('error', (e) => {
  console.log(JSON.stringify([{ step: 'ws-error', error: e.message || String(e) }]));
  process.exit(1);
});
setTimeout(() => { console.log(JSON.stringify([{ step: 'timeout', collected: out }])); process.exit(2); }, 120000);
