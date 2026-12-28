// 안드로이드 앱에서 claude.ai 아티팩트 기능(window.claude)을 대신하고, 휴대폰 안의 문서 인식기로 식단표를 읽는다.
// 식단, 설정, 사진은 모두 휴대폰 안에만 있다. 앱에 인터넷 권한이 없다.
{
  const P = 'doc:', subs = new Set();
  localStorage.removeItem('apiKey'); // 1.0에서 쓰던 키를 지운다
  const read = p => { const t = localStorage.getItem(P + p); return t ? JSON.parse(t) : undefined; };
  const list = c => Object.keys(localStorage).filter(k => k.startsWith(P + c + '/')).sort().map(k => k.slice(P.length));
  const snap = p => { const d = read(p); return { id: p.split('/').at(-1), exists: !!d, data: () => d }; };
  const query = c => ({ docs: list(c).map(snap), metadata: { fromCache: false } });
  const fire = () => subs.forEach(([c, f]) => f(query(c)));
  const merge = (a, b) => { const o = { ...a }; for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? merge(o[k] || {}, b[k]) : b[k]; return o; };
  const put = (p, d) => { localStorage.setItem(P + p, JSON.stringify(d)); fire(); };
  const db = {
    doc: p => ({ get: async () => snap(p), set: async d => put(p, d), update: async d => put(p, merge(read(p), d)), delete: async () => { localStorage.removeItem(P + p); fire(); } }),
    collection: c => ({ onSnapshot(f) { const s = [c, f]; subs.add(s); setTimeout(() => f(query(c))); return () => subs.delete(s); } }),
  };

  // ---- 식단표 읽기 ----
  // 표 나누기와 이름 특정은 계산이 많아 별도 일꾼(Worker)에서 하고, 글자 인식만 휴대폰 기능(Android.ocr)을 부른다.
  const waits = new Map(); let seq = 0;
  window.onOcr = (id, r) => { waits.get(id)?.(r); waits.delete(id); };
  const ocr = o => new Promise(ok => {
    const c = document.createElement('canvas'); c.width = o.w; c.height = o.h;
    const x = c.getContext('2d'), d = x.createImageData(o.w, o.h);
    for (let i = 0; i < o.g.length; i++) { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = o.g[i]; d.data[i * 4 + 3] = 255; }
    x.putImageData(d, 0, 0); waits.set(++seq, ok);
    window.Android.ocr(seq, c.toDataURL('image/png').split(',')[1]);
  });
  const JOB = `onmessage = ({ data: m }) => { try {
    if (m.rgba) { const N = Reader.loadNet(m.net); self.P = Reader.plan(Reader.toGray(m.rgba, m.w, m.h), N); if (!P) return postMessage({ none: 1 }); self.S = Reader.sheets(P); return postMessage({ S: S.map(o => ({ w: o.w, h: o.h, g: o.g })) }); }
    const { reads, head } = Reader.gather(P, S, m.syms), r = Reader.assemble(P, reads, head, Foods, Foods.dict(m.words), m.known); if (!r) return postMessage({ none: 1 });
    const asks = Reader.asks(r); postMessage({ r, asks, size: [P.im.w, P.im.h] });
  } catch (e) { postMessage({ fail: String(e && e.stack || e) }); } };`;
  const text = u => fetch(u).then(r => r.text());
  const words = () => JSON.parse(localStorage.getItem('words') || '[]');
  window.learn = ns => localStorage.setItem('words', JSON.stringify([...new Set([...words(), ...ns])].slice(-2000)));
  window.readMenu = async (file, { signal, known, onProgress }) => {
    onProgress('표를 나누는 중입니다.', 5);
    let b; try { b = await createImageBitmap(file); } catch { throw { code: 'image_rejected' }; }
    const k = Math.min(1, 2400 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height);
    const src = (await Promise.all(['reader.js', 'foods.js'].map(text))).join('\n') + '\n' + JOB, net = JSON.parse(await text('digits.json'));
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), w = new Worker(url);
    const call = m => new Promise((ok, no) => {
      w.onmessage = e => e.data.none ? no({ code: 'no_table' }) : e.data.fail ? (console.error(e.data.fail), no({ code: 'reader' })) : ok(e.data);
      w.onerror = e => { console.error(e.message); no({ code: 'reader' }); };
      signal.addEventListener('abort', () => no({ code: 'cancelled' }), { once: true });
      if (signal.aborted) no({ code: 'cancelled' }); else w.postMessage(m);
    });
    try {
      const { S } = await call({ rgba: x.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height, net }), syms = [];
      for (const o of S) {
        if (signal.aborted) throw { code: 'cancelled' };
        const r = await ocr(o); if (!r) throw { code: 'reader' };
        syms.push(r); onProgress('글자를 읽는 중입니다. 정확하도록 세 번씩 읽습니다.', 15 + syms.length / S.length * 70);
      }
      onProgress('음식 이름을 맞춰 보는 중입니다.', 90);
      const { r, asks, size } = await call({ syms, words: words(), known }), f = c.width / size[0];
      for (const a of asks) { // 원본 조각
        const q = a.box, e = document.createElement('canvas'), z = 3; e.width = q.w * z; e.height = q.h * z;
        const y = e.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(c, q.x * f, q.y * f, q.w * f, q.h * f, 0, 0, e.width, e.height); a.img = e.toDataURL('image/png');
      }
      return { sheet: r, asks, small: b.width < 940 };
    } finally { w.terminate(); URL.revokeObjectURL(url); }
  };

  const downloads = { async save({ filename, data }) { if (!window.Android?.saveIcs(filename, data)) throw { code: 'unavailable' }; return { status: 'saved' }; } };

  // 미리 넣어 둔 식단(seed.json)이 있으면 첫 실행 때 한 번만 채운다
  const ready = localStorage.getItem('seeded') ? Promise.resolve() : fetch('seed.json').then(r => r.ok ? r.json() : {}).catch(() => ({}))
    .then(s => { for (const [p, d] of Object.entries(s)) if (!read(p)) localStorage.setItem(P + p, JSON.stringify(d)); localStorage.setItem('seeded', '1'); });
  const ns = { db, downloads, user: { id: async () => 'me' } };
  window.claude = { use: async n => { await ready; return ns[n] ?? null; } };

  addEventListener('DOMContentLoaded', () => {
    const $ = i => document.getElementById(i);
    $('un').textContent = '키즈노트에서 받은 식단표 이미지를 고르세요. 이 휴대폰 안에서만 읽고, 사진은 밖으로 보내지 않습니다.';
    $('ics').textContent = '휴대폰 캘린더에 추가';
    // ---- 저녁 알림 ----
    $('ab').insertAdjacentHTML('afterend', '<button id="nb" class="chip"></button>');
    document.body.insertAdjacentHTML('beforeend', `<dialog id="nd"><div class="hd"><h2>저녁 알림</h2><button id="nx2">완료</button></div>
<p>전날 저녁에 다음 날 식단을 식판 그림으로 알려 드립니다. 식단이 없는 날은 알리지 않습니다.</p>
<div class="row"><button id="no" class="chip"></button><label class="f">알림 시각<input type="time" id="nt" style="min-height:44px;border:1.5px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--bg)"></label></div>
<p class="warn" id="nw" role="status"></p><div class="row"><button id="np">미리 보기</button></div>
<p class="k">휴대폰이 절전 중이면 몇 분 늦을 수 있습니다. 위에서 고른 식단과 알레르기가 알림에도 쓰입니다.</p></dialog>`);
    const state = () => JSON.parse(window.Android?.getAlarm?.() || '{"on":false,"time":"19:00","allowed":true}');
    const draw = window.onAlarm = () => {
      const s = state(); $('nb').textContent = s.on ? `저녁 알림 ${s.time}` : '저녁 알림 켜기'; $('nb').setAttribute('aria-pressed', s.on);
      $('no').textContent = s.on ? '켜짐' : '꺼짐'; $('no').setAttribute('aria-pressed', s.on); $('nt').value = s.time;
      $('nw').textContent = s.on && !s.allowed ? '휴대폰 설정에서 이 앱의 알림이 막혀 있습니다. 설정 > 알림에서 허용해 주세요.' : '';
    };
    draw();
    const set = (on, t) => { window.Android?.setAlarm(on, t); draw(); };
    $('nb').onclick = () => { draw(); $('nd').showModal(); };
    $('nx2').onclick = () => $('nd').close();
    $('no').onclick = () => { const s = state(); set(!s.on, s.time); };
    $('nt').onchange = e => { if (e.target.value) set(state().on, e.target.value); };
    let last = '', all = {};
    const push = () => { // 화면에 보이는 달만이 아니라 고른 식단 전체를 알림에 넘긴다
      const p = read('data/users/me/prefs') || {}, s = list('menus').map(read), ty = [...new Set(s.map(x => x.type))].sort(window.Menu.byType), on = p.types?.filter(x => ty.includes(x));
      const t = JSON.stringify(all = window.Menu.notices(s.filter(x => (on?.length ? on : ty.slice(0, 1)).includes(x.type)), p.allergy || []));
      if (t !== last) { last = t; window.Android?.setNotices(t); }
    };
    window.onSheets = () => setTimeout(push, 300);
    $('np').onclick = () => {
      push(); const d = new Date(Date.now() + 864e5), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, ks = Object.keys(all).sort();
      const day = ks.find(x => x >= k) || ks.at(-1);
      $('nw').textContent = !day ? '먼저 식단표를 넣어 주세요.' : window.Android?.preview(day) ? `${+day.slice(5, 7)}월 ${+day.slice(8)}일 식단으로 알림을 띄웠습니다. 화면을 위에서 내려 확인하세요.` : '알림을 띄우지 못했습니다. 휴대폰 설정에서 알림을 허용해 주세요.';
    };
    window.onShared = async () => {
      const [a, z] = JSON.parse(window.Android?.takeShared() || '[0,0]'), files = [];
      for (let i = a; i < z; i++) { const r = await fetch('shared/' + i); if (r.ok) { const b = await r.blob(); files.push(new File([b], `공유한 사진 ${i + 1}`, { type: b.type })); } }
      if (files.length) dispatchEvent(new CustomEvent('menu-files', { detail: files }));
    };
    ready.then(window.onShared);
  });
}
