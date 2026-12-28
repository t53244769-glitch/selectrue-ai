// 식단표 이미지에서 표 칸과 알레르기 동그라미 번호를 찾는다. 글자 인식은 밖(휴대폰의 문서 인식기)에서 받아 온다.
// 이미지는 {w,h,g} — g는 0~255 밝기 배열. 화면과 무관한 순수 함수만 둔다.
(function (root) {
  // r은 붉은 정도(빨간 글씨 찾기용)
  const toGray = (rgba, w, h) => {
    const g = new Uint8Array(w * h), r = new Uint8Array(w * h);
    for (let i = 0; i < g.length; i++) { const R = rgba[i * 4], G = rgba[i * 4 + 1], B = rgba[i * 4 + 2]; g[i] = (R * 299 + G * 587 + B * 114) / 1000; r[i] = Math.max(0, R - (G + B) / 2); }
    return { w, h, g, r };
  };
  function resize(im, f) {
    if (Math.abs(f - 1) < .01) return im;
    const w = Math.round(im.w * f), h = Math.round(im.h * f), n = Math.max(1, Math.round(1.6 / f)), o = { w, h };
    for (const k of ['g', 'r']) {
      const a = im[k], b = o[k] = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let s = 0;
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          const X = Math.min(im.w - 1.001, Math.max(0, (x + (i + .5) / n) / f - .5)), Y = Math.min(im.h - 1.001, Math.max(0, (y + (j + .5) / n) / f - .5)), u = X | 0, v = Y | 0, p = X - u, q = Y - v, m = v * im.w + u;
          s += (a[m] * (1 - p) + a[m + 1] * p) * (1 - q) + (a[m + im.w] * (1 - p) + a[m + im.w + 1] * p) * q;
        }
        b[y * w + x] = s / n / n;
      }
    }
    return o;
  }
  const groups = (n, on) => { const o = []; for (let i = 0; i < n; i++) if (on(i)) { const l = o.at(-1); if (l && i - l[1] <= 3) l[1] = i; else o.push([i, i]); } return o; };

  // 표의 세로줄로 열을, 열마다 가로줄로 칸을 나눈다 → [{c:열번호, x0,y0,x1,y1}] (줄은 뺀 안쪽)
  function cells({ w, h, g }) {
    const dark = (x, y) => g[y * w + x] < 140, min = Math.max(10, w * .015);
    const run = new Float64Array(w);
    for (let x = 0; x < w; x++) for (let y = 0, r = 0; y <= h; y++) if (y < h && dark(x, y)) r++; else { if (r >= min) run[x] += r; r = 0; }
    const xs = groups(w, x => run[x] > h * .38), out = [];
    for (let c = 0; c + 1 < xs.length; c++) {
      const a = xs[c][1] + 1, b = xs[c + 1][0] - 1;
      if (b - a < w * .015) continue;
      const row = y => { let n = 0; for (let x = a; x <= b; x++) n += dark(x, y); return n > (b - a + 1) * .92; };
      const ys = groups(h, row);
      for (let i = 0; i + 1 < ys.length; i++) {
        const y0 = ys[i][1] + 1, y1 = ys[i + 1][0] - 1;
        // 양옆 세로줄이 이 칸 높이 내내 이어져야 한다 (아래쪽 원산지 표처럼 칸이 어긋난 곳은 뺀다)
        const side = ([p, q]) => { let n = 0; for (let y = y0; y <= y1; y++) { let v = 0; for (let x = Math.max(0, p - 1); x <= Math.min(w - 1, q + 1); x++) v |= dark(x, y); n += v; } return n > (y1 - y0 + 1) * .85; };
        if (y1 - y0 >= w * .008 && side(xs[c]) && side(xs[c + 1])) out.push({ c, x0: a, y0, x1: b, y1 });
      }
    }
    return out;
  }

  // 동그라미 후보: 지름 약 12픽셀(너비 992 기준) 고리와 닮은 자리. 점 24개를 재되 고리가 아니면 일찍 그만둔다.
  const PT = [0, .5].map(f => Array.from({ length: 24 }, (_, k) => {
    const t = (k * 7 % 24) * Math.PI / 12, c = Math.cos(t), s = Math.sin(t); // 7칸씩 건너뛰어 사방을 고루 먼저 본다
    return [5.5, 6, 4.2].flatMap(r => [Math.round(f + c * r), Math.round(s * r)]);
  }));
  function rings(im, cell, th = .45) {
    const { x0, y0, x1, y1 } = cell, D = [], bg = bgOf(im, cell), w = x1 - x0 + 1, h = y1 - y0 + 1, P = 7, W = w + P * 2, d = new Float32Array(W * (h + P * 2));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[(y + P) * W + x + P] = Math.max(0, bg - im.g[(y + y0) * im.w + x + x0]) / (bg || 1);
    for (let y = 5; y < h - 4; y++) for (let x = 5; x < w - 4; x++) for (let f = 0; f < 2; f++) {
      const o = (y + P) * W + x + P; let on = 0, miss = 0, gap = 0, k = 0;
      for (const q of PT[f]) {
        const v = Math.max(d[o + q[1] * W + q[0]], d[o + q[3] * W + q[2]]);
        on += Math.min(1, v * 1.6); if (v < .15 && ++miss > 6) break;
        gap += d[o + q[5] * W + q[4]]; k++;
      }
      if (k < 24) continue;
      const s = on / 24 - gap / 24 * .4 - miss * .03;
      if (s > th) D.push({ x: x + x0 + f / 2, y: y + y0, s });
    }
    return nms(D, 4);
  }
  const nms = (D, d) => { const o = []; for (const p of D.sort((a, b) => b.s - a.s)) if (!o.some(q => Math.hypot(q.x - p.x, q.y - p.y) < d)) o.push(p); return o; };

  const bgOf = ({ w, g }, { x0, y0, x1, y1 }) => {
    const hist = new Uint32Array(256); let bg = 255, n = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) hist[g[y * w + x]]++;
    while (bg > 0 && (n += hist[bg]) < (x1 - x0 + 1) * (y1 - y0 + 1) * .4) bg--;
    return bg;
  };

  // 칸에서 동그라미(nums)를 지우고 글줄을 나눈다 → {ink: 어두움 0~1, w, h, lines:[{y0,y1,x0,x1}]} (칸 안 좌표)
  function textLines(im, cell, nums) {
    const { x0, y0, x1, y1 } = cell, w = x1 - x0 + 1, h = y1 - y0 + 1, bg = bgOf(im, cell), ink = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = (bg - im.g[(y + y0) * im.w + x + x0]) / bg, X = x + x0, Y = y + y0;
      ink[y * w + x] = v < .06 || x < 1 || y < 1 || x > w - 2 || y > h - 2 || nums.some(q => Math.hypot(q.x - X, q.y - Y) < 7.1) ? 0 : v;
    }
    const prof = Array.from({ length: h }, (_, y) => { let s = 0; for (let x = 0; x < w; x++) s += ink[y * w + x]; return s; });
    // 빈 줄로 먼저 나누고, 두 줄 높이로 붙은 덩어리는 가장 옅은 곳에서 자른다
    const runs = []; let a = -1;
    for (let y = 0; y <= h; y++) if (y < h && prof[y] > .5) { if (a < 0) a = y; } else if (a >= 0) { runs.push([a, y - 1]); a = -1; }
    // '두유'처럼 글자 안에 가로로 빈 틈이 있으면 다시 붙인다
    for (let i = 1; i < runs.length; i++) if (runs[i][0] - runs[i - 1][1] <= 3 && runs[i][1] - runs[i - 1][0] < 14) { runs[i - 1][1] = runs[i][1]; runs.splice(i--, 1); }
    const cut = [], split = ([p, q]) => {
      const n = Math.round((q - p + 1) / 13);
      if (n < 2) { cut.push([p, q]); return; }
      const c = p + (q - p + 1) / n; let b = Math.round(c), m = 1e9;
      for (let y = Math.max(p + 7, Math.floor(c - 3)); y <= Math.min(q - 6, Math.ceil(c + 3)); y++) { const v = prof[y] + Math.abs(y - c) * .3; if (v < m) { m = v; b = y; } }
      split([p, b - 1]); split([b, q]);
    };
    runs.forEach(split);
    const lines = [];
    for (const [p, q] of cut) {
      let l = w, r = -1, s = 0;
      for (let y = p; y <= q; y++) for (let x = 0; x < w; x++) if (ink[y * w + x] > .25) { s++; if (x < l) l = x; if (x > r) r = x; }
      if (q - p < 5 || s < 8) continue; // 잘린 획 부스러기
      lines.push({ y0: p, y1: q, x0: l, x1: r });
    }
    return { ink, w, h, lines };
  }

  // 글줄 하나를 k배로 매끄럽게 키운다 (Catmull-Rom) → {w,h,g}
  function enlarge(t, l, k, pad = 4) {
    const w = (l.x1 - l.x0 + 1 + pad * 2) * k, h = (l.y1 - l.y0 + 1 + pad * 2) * k, g = new Uint8Array(w * h);
    const px = (x, y) => x < l.x0 || x > l.x1 || y < l.y0 || y > l.y1 ? 0 : t.ink[y * t.w + x];
    const cr = (a, b, c, d, f) => b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
    for (let y = 0; y < h; y++) {
      const sy = (y + .5) / k - .5 - pad + l.y0, iy = Math.floor(sy), fy = sy - iy;
      for (let x = 0; x < w; x++) {
        const sx = (x + .5) / k - .5 - pad + l.x0, ix = Math.floor(sx), fx = sx - ix, r = j => cr(px(ix - 1, j), px(ix, j), px(ix + 1, j), px(ix + 2, j), fx);
        g[y * w + x] = 255 * (1 - Math.min(1, Math.max(0, cr(r(iy - 1), r(iy), r(iy + 1), r(iy + 2), fy) * 1.15)));
      }
    }
    return { w, h, g };
  }

  // 글줄들을 넉넉히 띄워 한 장에 쌓는다. 각 줄의 y 범위를 돌려줘서 인식 결과를 제자리로 되돌린다.
  function stack(imgs, gap) {
    const w = Math.max(...imgs.map(i => i.w)) + gap * 2, at = []; let h = gap;
    for (const i of imgs) { at.push([h, h + i.h]); h += i.h + gap; }
    const g = new Uint8Array(w * h).fill(255);
    imgs.forEach((i, n) => { for (let y = 0; y < i.h; y++) g.set(i.g.subarray(y * i.w, (y + 1) * i.w), (at[n][0] + y) * w + gap); });
    return { w, h, g, at };
  }

  // 동그라미 안 숫자 판별기(작은 신경망). net은 digits.json, 가중치는 int8.
  function loadNet(j) {
    const o = {};
    for (const k in j) { const b = typeof atob === 'function' ? Uint8Array.from(atob(j[k].d), c => c.charCodeAt(0)) : Buffer.from(j[k].d, 'base64'), v = new Int8Array(b.buffer, b.byteOffset, b.length); o[k] = Float32Array.from(v, x => x * j[k].s); }
    return o;
  }
  function patch({ w, h, g }, x, y) {
    const p = new Float32Array(361);
    for (let j = 0; j < 19; j++) for (let i = 0; i < 19; i++) {
      const X = x + i - 9, Y = y + j - 9, x0 = Math.min(w - 2, Math.max(0, Math.floor(X))), y0 = Math.min(h - 2, Math.max(0, Math.floor(Y))), fx = Math.min(1, Math.max(0, X - x0)), fy = Math.min(1, Math.max(0, Y - y0)), o = y0 * w + x0;
      p[j * 19 + i] = (g[o] * (1 - fx) + g[o + 1] * fx) * (1 - fy) + (g[o + w] * (1 - fx) + g[o + w + 1] * fx) * fy;
    }
    const s = Float32Array.from(p).sort(), bg = s[306];
    return p.map(v => Math.min(1, Math.max(0, (bg - v) / Math.max(bg, 1))));
  }
  function conv(x, ci, n, W, B, co) {
    const m = n - 2, o = new Float32Array(co * m * m);
    for (let c = 0; c < co; c++) for (let y = 0; y < m; y++) for (let X = 0; X < m; X++) {
      let s = B[c];
      for (let d = 0; d < ci; d++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) s += W[((c * ci + d) * 3 + a) * 3 + b] * x[(d * n + y + a) * n + X + b];
      o[(c * m + y) * m + X] = s > 0 ? s : 0;
    }
    return o;
  }
  const pool = (x, c, n, m, st, f) => { const o = new Float32Array(c * m * m); for (let d = 0; d < c; d++) for (let y = 0; y < m; y++) for (let X = 0; X < m; X++) { const i = (d * n + y * st) * n + X * st; o[(d * m + y) * m + X] = f(x[i], x[i + 1], x[i + n], x[i + n + 1]); } return o; };
  function classify(N, p) {
    let x = conv(p, 1, 19, N['c1.weight'], N['c1.bias'], 12);
    x = pool(conv(x, 12, 17, N['c2.weight'], N['c2.bias'], 24), 24, 15, 7, 2, Math.max);
    x = pool(conv(x, 24, 7, N['c3.weight'], N['c3.bias'], 32), 32, 5, 4, 1, (a, b, c, d) => (a + b + c + d) / 4);
    const z = Array.from({ length: 20 }, (_, k) => { let s = N['f.bias'][k]; for (let i = 0; i < 512; i++) s += N['f.weight'][k * 512 + i] * x[i]; return s; });
    const m = Math.max(...z), e = z.map(v => Math.exp(v - m)), t = e.reduce((a, b) => a + b);
    return e.map(v => v / t);
  }
  // 칸 안의 알레르기 번호 → [{x,y,k:번호,p:확신}] 읽는 순서대로
  function numbers(im, cell, N) {
    const H = [];
    for (const q of rings(im, cell, .4)) {
      const p = classify(N, patch(im, q.x, q.y)); if (p[0] >= .5) continue;
      let k = 1; for (let i = 2; i < 20; i++) if (p[i] > p[k]) k = i;
      H.push({ x: q.x, y: q.y, s: 1 - p[0] + p[k], k, p: p[k] });
    }
    return nms(H, 7).sort((a, b) => a.y - b.y || a.x - b.x);
  }

  // 동그라미 지름이 약 12픽셀이 되는 배율로 맞춘다 (키즈노트 원본은 너비 992에서 1배)
  function normalize(im, N) {
    let best = null;
    for (const W of [992, 1100, 890, 1230, 800]) {
      const t = resize(im, W / im.w), cs = cells(t).filter(c => c.c > 1 && c.y1 - c.y0 < t.h * .2).sort((a, b) => (b.y1 - b.y0) - (a.y1 - a.y0)).slice(0, 16);
      let n = 0, sum = 0; for (const c of cs) for (const q of numbers(t, c, N)) { n++; sum += q.p > .85 ? q.p : 0; }
      if (!best || sum > best.sum) best = { t, sum };
      if (n > 5 && sum / n > .93) break;
    }
    return best.t;
  }

  const ROWS = { '일자/요일': 'date', 날짜: 'date', 요일: 'date', 일자: 'date', 구분: 'date', 오전간식: 'meal', 간식: 'meal', 중식: 'meal', 점심: 'meal', 오후간식: 'meal', 석식: 'meal', 저녁: 'meal', 조식: 'meal', 아침: 'meal', 초기: 'meal', 중기: 'meal', 후기: 'meal', 완료기: 'meal', '열량/단백질': 'k', 열량: 'k', 칼로리: 'k' };
  const HOLI = { '01-01': '신정', '03-01': '삼일절', '05-05': '어린이날', '06-06': '현충일', '08-15': '광복절', '10-03': '개천절', '10-09': '한글날', '12-25': '성탄절' };
  const DAYS = ['컬러day', '싹싹day', '쑥쑥day', '제철day', '글로벌day', '생일day', '전통day', '채식day', '나들이식단', '수다날'];

  // 공휴일 그림 칸인가: 바탕과 다른 색이 칸의 3분의 1을 넘으면 글자가 아니다
  function picture(im, c) {
    if (c.y1 - c.y0 < 30) return false;
    const n = new Uint32Array(256); let all = 0, off = 0;
    for (let y = c.y0 + 3; y < c.y1 - 2; y++) for (let x = c.x0 + 3; x < c.x1 - 2; x++) { n[im.g[y * im.w + x]]++; all++; }
    const bg = n.indexOf(Math.max(...n));
    n.forEach((v, g) => { if (Math.abs(g - bg) > 24) off += v; });
    return (c.off = off / all) > .33;
  }
  // 1단계: 인식기에 보낼 글줄을 뽑는다. lines[i].im은 원래 크기 글줄, 여러 배율로 키워 읽힌다.
  function plan(im0, N) {
    const im = normalize(im0, N), cs = cells(im), L = [];
    const wide = cs.filter(c => c.x1 - c.x0 > im.w * .045);
    if (wide.length < 12) return null;
    const first = Math.min(...wide.map(c => c.c));
    for (const c of wide) {
      const label = c.c === first;
      c.nums = label ? [] : numbers(im, c, N);
      if (c.y1 - c.y0 > im.h * .2 || picture(im, c)) { c.lines = []; c.nums = []; continue; } // 그림이나 안내문 칸
      const t = textLines(im, c, c.nums);
      c.t = t;
      c.lines = t.lines.map(l => {
        let red = 0, n = 0;
        for (let y = l.y0; y <= l.y1; y++) for (let x = l.x0; x <= l.x1; x++) if (t.ink[y * t.w + x] > .3) { n++; if (im.r[(y + c.y0) * im.w + x + c.x0] > 45) red++; }
        const o = { ...l, red: red > n * .5, face: rings(im, { ...c, y0: c.y0 + Math.max(0, l.y0 - 2), y1: Math.min(c.y1, c.y0 + l.y1 + 2) }, .5).length > 0 && l.x1 - l.x0 < 14 };
        L.push(o); return o;
      });
      delete c.t; c.ink = t;
    }
    return { im, cells: wide, first, L };
  }
  // k배로 키운 글줄. 글자가 한둘뿐이면(쌀밥, 귤) 인식기가 놓치므로 긴 글줄(near) 오른쪽에 붙이고, 잰 자리(off)로 도로 떼어 낸다.
  const SHORT = 28;
  function strip(c, l, k, near) {
    const e = enlarge(c.ink, l, k);
    if (!near) return { ...e, off: 0 };
    const a = enlarge(near[0].ink, near[1], k), gap = 6 * k, off = a.w + gap, w = off + e.w, h = Math.max(a.h, e.h), g = new Uint8Array(w * h).fill(255);
    for (let y = 0; y < a.h; y++) g.set(a.g.subarray(y * a.w, (y + 1) * a.w), y * w);
    for (let y = 0; y < e.h; y++) g.set(e.g.subarray(y * e.w, (y + 1) * e.w), y * w + off);
    return { w, h, g, off };
  }

  // 인식기에 보낼 이미지들. head는 제목 부분, 나머지는 글줄을 띄워 쌓은 것(배율 셋으로 세 번 읽는다).
  function sheets(P, scales = [4, 3, 5], per = 24) {
    const top = Math.min(...P.cells.filter(c => c.c === P.first && c.y1 - c.y0 < P.im.h * .06).map(c => c.y0), P.im.h * .3) | 0;
    const { w, g } = P.im, hh = Math.max(40, top), hd = resize({ w, h: hh, g: g.slice(0, w * hh), r: new Uint8Array(w * hh) }, 2), out = [{ head: true, w: hd.w, h: hd.h, g: hd.g }];
    const own = new Map(); for (const c of P.cells) for (const l of c.lines) own.set(l, c);
    const long = P.L.filter(l => own.get(l).c !== P.first && !l.face && l.x1 - l.x0 > 45 && l.x1 - l.x0 < 80).map(l => [own.get(l), l]);
    for (const k of scales) for (let i = 0; i < P.L.length; i += per) {
      const im = P.L.slice(i, i + per).map((l, j) => strip(own.get(l), l, k, l.x1 - l.x0 < SHORT && long.length ? long[((i + j) * 5 + k) % long.length] : null));
      out.push({ ...stack(im, 6 * k), from: i, off: im.map(e => e.off) });
    }
    return out;
  }
  // 인식 결과(글자마다 [글자,왼쪽,위,오른쪽,아래])를 글줄별 문자열로 되돌린다
  function gather(P, sh, syms) {
    const reads = P.L.map(() => []); let head = [];
    sh.forEach((o, n) => {
      if (o.head) { head = syms[n].map(l => l.t); return; }
      const rows = o.at.map(() => []);
      for (const l of syms[n]) {
        const b = l.s.map(s => (s[2] + s[4]) / 2), y = b.reduce((a, x) => a + x, 0) / (b.length || 1);
        let i = 0; for (let k = 1; k < rows.length; k++) if (Math.abs((o.at[k][0] + o.at[k][1]) / 2 - y) < Math.abs((o.at[i][0] + o.at[i][1]) / 2 - y)) i = k;
        rows[i].push(...l.s);
      }
      rows.forEach((r, k) => reads[o.from + k].push(r.filter(s => (s[1] + s[3]) / 2 > o.off[k]).sort((a, b) => a[1] - b[1]).map(s => s[0]).join('')));
    });
    return { reads, head };
  }

  // 2단계: 읽은 글자(reads: 줄마다 여러 번 읽은 문자열)로 식단을 짠다.
  function assemble(P, reads, head, F, D, known = []) {
    const { cells: cs, first, L } = P, rd = l => reads[L.indexOf(l)].map(s => F.squash(s).replace(/["“”×✕]/g, '*')).filter(Boolean);
    const lab = cs.filter(c => c.c === first).sort((a, b) => a.y0 - b.y0);
    for (const c of lab) {
      const s = F.squash(c.lines.map(l => F.vote(rd(l).length ? rd(l) : [''])).join('')); let b = null;
      for (const k in ROWS) { const e = F.dist(s, k) / k.length; if (!b || e < b.e) b = { k, e }; }
      if (s && b.e < .45) { c.row = b.k; c.kind = ROWS[b.k]; }
    }
    const rows = lab.filter(c => c.kind), start = rows.find(c => c.kind === 'date');
    if (!start) return null;
    // 날짜: 읽은 숫자들이 "한 칸에 하루, 한 줄에 이레"로 이어지는 기준을 다수결로 찾는다
    const dates = rows.filter(c => c.kind === 'date'), votes = {}, at = (r, c) => cs.find(x => x.c === c && (x.y0 + x.y1) / 2 > r.y0 && (x.y0 + x.y1) / 2 < r.y1);
    const cols = [...new Set(cs.filter(c => c.c > first).map(c => c.c))].sort((a, b) => a - b);
    dates.forEach((r, i) => cols.forEach((c, j) => { const x = at(r, c); for (const l of x?.lines || []) for (const s of rd(l)) { const m = s.match(/^(\d{1,2})일?\D/); if (m && +m[1] > 0 && +m[1] < 32) votes[+m[1] - i * 7 - j] = (votes[+m[1] - i * 7 - j] || 0) + 1; } }));
    const base = +Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!Number.isFinite(base)) return null;

    const H = head.join('\n'), ym = H.match(/(20\d\d)\s*년\s*(\d{1,2})\s*월/), age = H.match(/만\s*(\d)\s*[-~–]\s*(\d)\s*세/), one = H.match(/만\s*(\d)\s*세/);
    const meals = rows.filter(c => c.kind === 'meal').map(c => c.row), main = /이유식/.test(H) || meals.includes('초기') ? '이유식' : ['중식', '점심', '석식', '저녁'].find(m => meals.includes(m)) || '';
    const month = ym ? `${ym[1]}-${ym[2].padStart(2, '0')}` : '', type = [age ? `만 ${age[1]}-${age[2]}세` : one ? `만 ${one[1]}세` : '', main].filter(Boolean).join(' ') || '식단';
    const stage = main === '이유식', days = {}, ask = [];

    dates.forEach((r, i) => cols.forEach((col, j) => {
      const d = base + i * 7 + j, dc = at(r, col), end = dates[i + 1]?.y0 ?? rows.at(-1).y1 + 9;
      if (d < 1 || d > 31 || !dc) return;
      const day = { w: '', label: '', holiday: '', meals: [], k: '' }, txt = dc.lines.flatMap(rd).filter(s => /\d/.test(s));
      if (!txt.length) return;
      const w = txt.map(s => s.match(/\d일?\(?([일월화수목금토])\)/)?.[1]).filter(Boolean); if (w.length) day.w = F.vote(w);
      const tail = txt.map(s => s.replace(/^\D?\d+일?\(?[일월화수목금토]?\)?/, '')).filter(Boolean);
      if (tail.length) {
        const cut = t => t.replace(/day$/, ''), best = tail.flatMap(t => DAYS.map(x => [x, F.dist(cut(t), cut(x)) / cut(x).length])).sort((a, b) => a[1] - b[1])[0], ko = tail.filter(t => /[가-힣]{2}/.test(t));
        day.label = best[1] < .3 ? best[0] : ko.length ? F.vote(ko) : '';
      }
      let last = null, lastMeal = null;
      for (const q of rows.filter(x => x.y0 > r.y0 && x.y0 < end)) {
        const c = at(q, col); if (!c || c.y1 - c.y0 > (q.y1 - q.y0) * 1.6) continue;
        if (q.kind === 'k') {
          const m = F.vote(c.lines.flatMap(rd).map(s => (s.match(/(\d{2,4})\D+(\d+(?:\.\d+)?)/) || []).slice(1).join('/')).filter(Boolean).concat(''));
          if (stage && lastMeal) lastMeal.k = m; day.k = m || day.k;
          if (last && c.nums.length) { last.a.push(...c.nums.map(n => n.k)); last.low = true; } // 열량 칸에 잘못 인쇄된 번호
          continue;
        }
        const it = items(c, stage), meal = { s: q.row, i: [] };
        for (const x of it) { x.d = d; x.s = q.row; meal.i.push(x); ask.push(x); last = x; }
        if (meal.i.length) { day.meals.push(meal); lastMeal = meal; }
      }
      const red = dc.lines.some(l => l.red) && !day.meals.length;
      if (red) day.holiday = HOLI[`${month.slice(5)}-${String(d).padStart(2, '0')}`] || '휴일';
      if (day.meals.length || red) days[d] = day;
    }));

    // 한 칸의 글줄과 번호를 음식으로 묶는다
    function items(c, all) {
      const ev = c.lines.map(l => ({ y: c.y0 + (l.y0 + l.y1) / 2, l }));
      const free = [];
      for (const n of c.nums) { const e = ev.map(v => [Math.abs(v.y + 1 - n.y), v]).sort((a, b) => a[0] - b[0])[0]; if (e && e[0] < 5.5) (e[1].n ||= []).push(n); else { const f = free.find(v => Math.abs(v.y - n.y) < 6); if (f) f.n.push(n); else free.push({ y: n.y, n: [n] }); } }
      const o = [];
      for (const v of [...ev, ...free].sort((a, b) => a.y - b.y)) {
        const q = v.l ? rd(v.l) : [], r = q.length && q.every(s => s === '1/3') ? ['1/3쌀밥'] : q, p = o.at(-1), nk = (v.n || []).map(n => n.k), low = (v.n || []).some(n => n.p < .8);
        // 숫자 뒤의 '쌀밥'을 놓치는 일이 잦아 1/3은 1/3쌀밥으로 보되 확인을 받는다
        if (v.l && ((!r.some(s => /[가-힣]/.test(s)) && (v.l.face || v.l.x1 - v.l.x0 < 8)) || (v.l.x1 - v.l.x0 < 18 && q.some(s => /[@©®☺]/.test(s))))) continue; // 웃는 얼굴 그림
        const add = () => { if (!p) return; p.a.push(...nk); p.low ||= low || (v.l && !r.length); if (v.l) { p.lines.push(v.l); p.r = p.r.length && r.length ? p.r.flatMap((s, i) => i < Math.max(p.r.length, r.length) ? [s + (r[i] ?? r[0])] : []) : [...p.r, ...r]; } p.full = v.l ? v.l.x1 - v.l.x0 > c.ink.w * .8 : p.full; };
        const len = Math.max(0, ...r.map(s => [...s].length));
        if (p && (!v.l || all || r.some(s => /^[&*+]/.test(s)) || p.r.some(s => /[&*+]$/.test(s)) || (p.full && !p.a.length && len <= 2) || (!p.a.length && p.w > .6 && p.r.some((s, i) => r[i] && !F.exact(s, D) && F.exact(s + r[i], D))))) { add(); continue; }
        if (!v.l) continue;
        o.push({ r, w: (v.l.x1 - v.l.x0) / c.ink.w, a: nk, red: v.l.red, low, lines: [v.l], c, full: v.l.x1 - v.l.x0 > c.ink.w * .8 });
      }
      return o;
    }

    // 이름 특정: 먼저 확실한 이름을 모으고, 애매한 것은 같은 식단표·지난 식단에 나온 이름과 이어 본다
    const memo = new Map(), dec = (x, prior) => { const k = x.r.join('|') + (prior ? '#' : ''); if (!memo.has(k)) memo.set(k, F.decide(x.r, D, prior)); return memo.get(k); };
    for (const x of ask) Object.assign(x, dec(x), x.r[0] === '1/3쌀밥' && x.r.length === 1 && { sure: false });
    const prior = new Set([...known.map(F.squash), ...ask.filter(x => x.sure).map(x => x.t)]);
    for (const x of ask) if (!x.sure && !(x.r.length === 1 && x.r[0] === '1/3쌀밥')) Object.assign(x, dec(x, prior));
    for (const day of Object.values(days)) for (const m of day.meals) m.i = m.i.map(x => ({ n: x.t || '?', a: [...new Set(x.a)].sort((a, b) => a - b), ...(x.red && { r: true }), src: x }));
    return { month, type, days };
  }
  // 확인 화면에 보여 줄 원본 조각의 자리 (normalize한 이미지 좌표)
  const box = x => { const c = x.c, ys = x.lines.flatMap(l => [l.y0, l.y1]); return { x: c.x0, y: Math.max(c.y0, c.y0 + Math.min(...ys) - 5), w: c.x1 - c.x0 + 1, h: Math.max(...ys) - Math.min(...ys) + 11 }; };

  // 사람이 봐야 할 음식에 번호표(q)를 달고, 같은 이름은 하나로 묶는다 → asks[q] = {n, alt, box, low}
  function asks(sheet) {
    const by = new Map(), out = [];
    for (const v of Object.values(sheet.days)) for (const m of v.meals) for (const i of m.i) {
      const x = i.src; delete i.src;
      if (x.sure && !x.low) continue;
      const k = i.n + '|' + i.a;
      if (!by.has(k)) { by.set(k, out.length); out.push({ d: x.d, s: x.s, alt: x.sure ? [] : [...new Set([...x.r, ...(x.alt || [])])].filter(t => t && t !== i.n).slice(0, 4), box: box(x), low: !!x.low, name: !x.sure }); }
      i.q = by.get(k);
    }
    return out;
  }

  const api = { asks, resize, normalize, plan, strip, sheets, gather, assemble, box, ROWS, loadNet, patch, classify, numbers, bgOf, textLines, enlarge, stack, toGray, cells, rings, nms };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Reader = api;
})(typeof self !== 'undefined' ? self : this);
