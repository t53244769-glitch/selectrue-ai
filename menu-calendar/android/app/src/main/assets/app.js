// 안드로이드 앱에서 claude.ai 아티팩트 기능(window.claude)을 대신한다.
// 식단과 설정은 휴대폰 안에만 저장하고, 사진 읽기는 사용자의 Claude API 키로 요청한다.
{
  const P = 'doc:', KEY = 'apiKey', subs = new Set();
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

  const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
  async function sample(prompt, { images = [], signal, onText }) {
    const apiKey = localStorage.getItem(KEY);
    if (!apiKey) throw { code: 'no_key' };
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true }); // 키 주인의 휴대폰에서만 쓰인다
    try {
      const pics = await Promise.all(images.map(async i => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: await b64(i) } })));
      const stream = client.beta.messages.stream({
        model: 'claude-opus-5-6', max_tokens: 64000, output_config: { effort: 'medium' },
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
        messages: [{ role: 'user', content: [...pics, { type: 'text', text: prompt }] }],
      }, { signal });
      let all = '';
      stream.on('text', delta => { all += delta; onText?.({ text: all, delta }); });
      const m = await stream.finalMessage();
      if (m.stop_reason === 'refusal') throw { code: 'refused' };
      return { text: m.content.filter(x => x.type === 'text').map(x => x.text).join(''), truncated: m.stop_reason === 'max_tokens' };
    } catch (e) {
      if (e?.code === 'refused') throw e;
      if (e instanceof Anthropic.APIUserAbortError || signal?.aborted) throw { code: 'cancelled' };
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw { code: 'bad_key' };
      if (e instanceof Anthropic.RateLimitError) throw { code: 'rate_limited' };
      if (e instanceof Anthropic.APIConnectionError) throw { code: 'offline' };
      if (e instanceof Anthropic.BadRequestError && /credit|billing/i.test(e.message)) throw { code: 'no_credit' };
      throw { code: 'upstream_error' };
    }
  }
  sample.limits = async () => ({ images: { maxCount: 4 } });

  const downloads = { async save({ filename, data }) { if (!window.Android?.saveIcs(filename, data)) throw { code: 'unavailable' }; return { status: 'saved' }; } };

  // 미리 넣어 둔 식단(seed.json)이 있으면 첫 실행 때 한 번만 채운다
  const ready = localStorage.getItem('seeded') ? Promise.resolve() : fetch('seed.json').then(r => r.ok ? r.json() : {}).catch(() => ({}))
    .then(s => { for (const [p, d] of Object.entries(s)) if (!read(p)) localStorage.setItem(P + p, JSON.stringify(d)); localStorage.setItem('seeded', '1'); });
  const ns = { db, sample, downloads, user: { id: async () => 'me' } };
  window.claude = { use: async n => { await ready; return ns[n] ?? null; } };

  addEventListener('DOMContentLoaded', () => {
    const $ = i => document.getElementById(i);
    $('un').textContent = '사진은 내 API 키로 Anthropic의 Claude에 보내 읽습니다. 읽은 식단은 이 휴대폰에만 저장됩니다.';
    $('ics').textContent = '휴대폰 캘린더에 추가';
    $('jobs').insertAdjacentHTML('beforebegin', '<div class="row"><button id="kb"></button></div>');
    document.body.insertAdjacentHTML('beforeend', `<dialog id="kd"><div class="hd"><h2>Claude API 키</h2><button id="kx">닫기</button></div>
<p>식단표 사진을 읽을 때 쓰는 키입니다. <a href="https://platform.claude.com/settings/keys">platform.claude.com</a>에서 만들 수 있고, 읽을 때마다 그 계정으로 요금이 나갑니다. 키는 이 휴대폰에만 저장합니다.</p>
<label class="f">API 키<input type="password" id="ki" autocomplete="off" placeholder="sk-ant-" style="min-height:44px;width:100%;border:1.5px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--bg)"></label>
<div class="row"><button class="go" id="ks">저장</button><button id="kr">키 지우기</button></div></dialog>`);
    const label = () => { const k = localStorage.getItem(KEY); $('kb').textContent = k ? 'API 키 바꾸기' : 'API 키 넣기'; $('kr').hidden = !k; };
    label();
    $('kb').onclick = () => { $('ki').value = ''; $('kd').showModal(); };
    $('kx').onclick = () => $('kd').close();
    $('ks').onclick = () => { const k = $('ki').value.trim(); if (k) localStorage.setItem(KEY, k); $('ki').value = ''; label(); $('kd').close(); };
    $('kr').onclick = () => { localStorage.removeItem(KEY); label(); $('kd').close(); };
    window.onShared = async () => {
      const [a, z] = JSON.parse(window.Android?.takeShared() || '[0,0]'), files = [];
      for (let i = a; i < z; i++) { const r = await fetch('shared/' + i); if (r.ok) { const b = await r.blob(); files.push(new File([b], `공유한 사진 ${i + 1}`, { type: b.type })); } }
      if (files.length) dispatchEvent(new CustomEvent('menu-files', { detail: files }));
    };
    ready.then(window.onShared);
  });
}
