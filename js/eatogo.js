/* =============================================================================
 *  外帶訂單看板（饗帶走）— 唯讀快照
 *  資料來源：js/eatogo-data.js（window.EATOGO_SNAPSHOT；由後台「訂單管理／已確認」
 *            取餐日 2027/2/4–2/5 匯出）。此頁只讀，不會寫入任何資料庫。
 *  解鎖：沿用員工看板密碼（GET ?staff=1&pw=… 只做密碼確認，不寫入）
 * ========================================================================== */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const CFG = window.CONFIG || {};
  const ENDPOINT = String((CFG.api && CFG.api.endpoint) || '').trim();
  const SNAP = window.EATOGO_SNAPSHOT || { orders: [] };

  const LS_PW = 'siam.staff.pw';
  const SS_PW = 'siam.staff.pw.session';
  const MANUAL_KEY = 'eatogo.manual.v1';

  /* 手動輸入訂單：只存這台裝置的 localStorage，不會寫入饗帶走後台或除夕訂單表 */
  function loadManual() {
    try { const a = JSON.parse(localStorage.getItem(MANUAL_KEY) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function saveManual() {
    try { localStorage.setItem(MANUAL_KEY, JSON.stringify(S.orders.filter((o) => o.manual))); } catch (e) {}
  }

  const S = { pw: '', orders: loadManual().concat((SNAP.orders || []).slice()), filter: 'all', sort: 'time', q: '' };

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => (n === '' || n == null || isNaN(Number(n))) ? '—' : '$' + Number(n).toLocaleString('zh-TW');
  const num = (n) => (n === '' || n == null || isNaN(Number(n))) ? 0 : Number(n);
  const isCancelled = (o) => o.status === '已取消';

  const md = (d) => String(d || '').slice(5).replace('-', '/');           // 2027-02-04 → 02/04
  const shortTime = (s) => { const m = String(s || '').match(/^\d{4}-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/); return m ? `${m[1]}/${m[2]} ${m[3]}:${m[4]}` : String(s || ''); };
  const fmtDT = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/); return m ? `${m[1]}/${m[2]}/${m[3]} ${m[4]}:${m[5]}` : String(s || ''); };

  const isFreePriced = (it) => /^\[優惠餐點\]/.test(it.n);

  /* ───────────────────────── 密碼 ───────────────────────── */
  function loadPw() { try { return localStorage.getItem(LS_PW) || sessionStorage.getItem(SS_PW) || ''; } catch (e) { return ''; } }
  function savePw(pw, remember) {
    try {
      if (remember) { localStorage.setItem(LS_PW, pw); sessionStorage.removeItem(SS_PW); }
      else { sessionStorage.setItem(SS_PW, pw); localStorage.removeItem(LS_PW); }
    } catch (e) { /* 私密模式 */ }
  }
  function clearPw() { try { localStorage.removeItem(LS_PW); sessionStorage.removeItem(SS_PW); } catch (e) {} }

  async function verifyPw(pw) {
    if (!ENDPOINT) throw new Error('尚未設定 API 網址（js/config.js 的 api.endpoint）');
    const res = await fetch(ENDPOINT + '?staff=1&pw=' + encodeURIComponent(pw) + '&t=' + Date.now(), { cache: 'no-store' });
    const data = await res.json();
    if (!data.ok) {
      const err = new Error(data.error || 'unknown');
      err.code = data.error; err.remaining = data.remaining;
      throw err;
    }
    return true;
  }

  function showLock(msg) {
    $('#staffApp').classList.add('hidden');
    $('#staffLock').classList.remove('hidden');
    if (msg) { const m = $('#pwMsg'); m.textContent = msg; m.classList.remove('hidden'); }
    $('#pwInput').focus();
  }
  function showApp() {
    $('#staffLock').classList.add('hidden');
    $('#staffApp').classList.remove('hidden');
    render();
  }

  /* ───────────────────────── 畫面 ───────────────────────── */
  const dates = () => Array.from(new Set(S.orders.map((o) => o.date))).sort();
  function tabsList() {
    const all = [{ key: 'all', label: '全部', n: S.orders.length }];
    dates().forEach((d) => all.push({ key: d, label: d.replace(/-/g, '/'), n: S.orders.filter((o) => o.date === d).length }));
    return all;
  }
  function renderTabs() {
    $('#tabs').innerHTML = tabsList().map((t) => `
      <button data-tab="${esc(t.key)}" class="tab ${S.filter === t.key ? 'on' : ''}">${esc(t.label)}
        <span class="ml-1 text-[10px] text-ink-mute">${t.n}</span></button>`).join('');
  }

  function filtered() {
    const q = S.q.trim().toLowerCase();
    const arr = S.orders.filter((o) => {
      if (S.filter !== 'all' && o.date !== S.filter) return false;
      if (!q) return true;
      const hay = [o.id, o.sn, o.member, o.rcpt, o.phone, o.memberPhone, o.note, o.invoice]
        .concat((o.items || []).map((it) => it.n)).join(' ').toLowerCase();
      return hay.includes(q);
    });
    if (S.sort === 'time-desc') {
      arr.sort((a, b) => (b.date + ' ' + b.time).localeCompare(a.date + ' ' + a.time) || String(a.id).localeCompare(String(b.id)));
    } else {
      arr.sort((a, b) => (a.date + ' ' + a.time).localeCompare(b.date + ' ' + b.time) || String(a.id).localeCompare(String(b.id)));
    }
    return arr;
  }

  function itemHTML(it) {
    const tags = [];
    if (isFreePriced(it)) tags.push('<span class="tag tag-add">優惠</span>');
    if (it.fixed && it.fixed.length) tags.push('<span class="tag tag-free">附贈</span>');
    let h = `<div class="flex items-baseline justify-between gap-3">
        <span>${esc(it.n)}<span class="text-ink-mute"> ×${num(it.q)}</span>${tags.join('')}</span>
        <span class="mono whitespace-nowrap">${money(it.a)}</span>
      </div>`;
    if (it.fixed && it.fixed.length) {
      h += `<div class="ml-3 text-[11px] text-ink-mute">附贈：${it.fixed.map((f) => esc(f[0]) + (f[1] > 1 ? ' ×' + f[1] : '')).join('、')}</div>`;
    }
    if (it.add && it.add.length) {
      h += `<div class="ml-3 text-[11px] text-ink-mute">加購：${it.add.map((f) => esc(f[0]) + ' ×' + f[1]).join('、')}</div>`;
    }
    if (it.note) h += `<div class="ml-3 text-[11px] text-ink-mute">選項：${esc(it.note)}</div>`;
    return h;
  }

  function rowHTML(o) {
    const totalQty = (o.items || []).reduce((s, it) => s + num(it.q), 0);
    return `
    <article class="row" data-order="${esc(o.id)}">
      <div class="px-4 py-3 cursor-pointer" data-toggle="${esc(o.id)}">
        <div class="row-grid">
          <div class="flex items-center gap-2">
            <span class="mono text-[12px]">${esc(o.id)}</span>
            ${o.manual ? '<span class="tag tag-add">手動</span>' : ''}
          </div>
          <div class="min-w-0">
            <p class="truncate text-[13px]">${esc(o.rcpt) || '（未填姓名）'}
              <span class="mono ml-1.5 text-[11px] text-ink-mute">${esc(o.phone)}</span>
            </p>
            <p class="mt-1 flex flex-wrap gap-x-2 text-[10px] text-ink-mute md:hidden">
              <span>取餐 ${md(o.date)} ${esc(o.time)}</span>
              <span>${esc(o.pay)}</span>
              <span class="ml-auto">${esc(shortTime(o.created))}</span>
            </p>
          </div>
          <div class="hidden text-[11.5px] mono md:block">${md(o.date)} ${esc(o.time)}</div>
          <div class="mono text-[13px] ${isCancelled(o) ? 'text-ink-mute line-through' : ''}">${money(o.total)}</div>
          <div><span class="badge ${isCancelled(o) ? 'badge-cancel' : 'badge-new'}">${esc(o.status)}</span></div>
          <div class="hidden text-[9.5px] text-ink-mute md:block col-date">${esc(shortTime(o.created))}</div>
        </div>
      </div>
      <div class="detail hidden px-4 pb-4 pt-1">
        <dl class="grid gap-2 text-[11.5px] leading-relaxed sm:grid-cols-2">
          <div class="sm:col-span-2"><dt class="mb-1 text-ink-mute">餐點內容（${(o.items || []).length} 項・${totalQty} 件）</dt>
            <dd class="space-y-1.5 border-l-2 border-[rgba(23,20,15,.15)] pl-3 leading-[1.8]">${(o.items || []).map(itemHTML).join('')}</dd></div>
          <div><dt class="inline text-ink-mute">付款：</dt><dd class="inline">${esc(o.pay)}・${esc(o.payStatus)}</dd></div>
          <div><dt class="inline text-ink-mute">取餐方式：</dt><dd class="inline">${esc(o.way) || '—'}</dd></div>
          <div><dt class="inline text-ink-mute">發票號碼：</dt><dd class="inline mono">${esc(o.invoice) || '—'}</dd></div>
          <div><dt class="inline text-ink-mute">發票載具：</dt><dd class="inline mono">${esc(o.carrier) || '—'}</dd></div>
          <div><dt class="inline text-ink-mute">統一編號：</dt><dd class="inline mono">${esc(o.taxId) || '—'}</dd></div>
          <div><dt class="inline text-ink-mute">公司名稱：</dt><dd class="inline">${esc(o.company) || '—'}</dd></div>
          <div><dt class="inline text-ink-mute">會員：</dt><dd class="inline">${esc(o.member) || '—'}
            ${o.memberPhone && o.memberPhone !== o.phone ? `<span class="mono ml-1 text-ink-mute">${esc(o.memberPhone)}</span>` : ''}</dd></div>
          <div><dt class="inline text-ink-mute">開單／確認：</dt><dd class="inline mono">${esc(fmtDT(o.created))}／${esc(fmtDT(o.accepted))}</dd></div>
          <div class="sm:col-span-2"><dt class="inline text-ink-mute">會員備註：</dt><dd class="inline ${o.note ? 'font-medium text-thai-red' : ''}">${esc(o.note) || '—'}</dd></div>
          <div class="sm:col-span-2 flex flex-wrap items-center gap-3 border-t border-[rgba(23,20,15,.08)] pt-2 text-[10px] tracking-[.06em] text-ink-mute">
            <span>${o.manual ? '手動輸入（僅存於本機）' : '後台單號 ' + esc(o.sn)}・總計 ${money(o.total)}${o.manual ? '' : '・' + esc(SNAP.source || '')}</span>
            ${o.manual ? `<button data-del-manual="${esc(o.id)}" class="ml-auto border border-thai-red/40 px-3 py-1 text-[10px] tracking-[.1em] text-thai-red transition hover:bg-thai-red hover:text-white">刪除手動訂單</button>` : ''}
          </div>
        </dl>
      </div>
    </article>`;
  }

  const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  function weekday(dateStr) {
    const d = new Date(String(dateStr) + 'T00:00:00');
    return isNaN(d) ? '' : '（' + WEEK[d.getDay()] + '）';
  }

  /* 依「取餐時間」分組（2027/02/04 11:00 …），每組顯示 張數與金額 */
  function render() {
    renderTabs();
    const list = filtered();
    const live = S.orders.filter((o) => !isCancelled(o));
    const ds = dates();
    const d1 = live.filter((o) => o.date === ds[0]);
    const d2 = live.filter((o) => o.date === ds[1]);

    $('#statActive').textContent = live.length;
    $('#statMoney').textContent = money(live.reduce((s, o) => s + num(o.total), 0));
    $('#statD1').textContent = d1.length ? `${d1.length} 筆` : '0 筆';
    $('#statD2').textContent = d2.length ? `${d2.length} 筆` : '0 筆';
    $('#snapInfo').textContent = '快照 ' + String(SNAP.fetchedAt || '');

    const groups = [];
    list.forEach((o) => {
      const key = o.date + ' ' + o.time;
      let g = groups[groups.length - 1];
      if (!g || g.key !== key) { g = { key, date: o.date, time: o.time, items: [] }; groups.push(g); }
      g.items.push(o);
    });
    $('#list').innerHTML = groups.map((g) => {
      const amt = g.items.reduce((s, o) => s + num(o.total), 0);
      const qty = g.items.reduce((s, o) => s + (o.items || []).reduce((t, it) => t + num(it.q), 0), 0);
      return `<section class="slot-group">
        <div class="slot-head">
          <h3>${esc(g.date.replace(/-/g, '/'))}${weekday(g.date)} ${esc(g.time)}</h3>
          <span class="slot-meta">${g.items.length} 張・${qty} 件・${money(amt)}</span>
        </div>
        <div class="mt-2 space-y-2">${g.items.map(rowHTML).join('')}</div>
      </section>`;
    }).join('');
    $('#empty').classList.toggle('hidden', list.length > 0);
    $('#listHead').classList.toggle('is-empty', list.length === 0);
    $('#listInfo').textContent = `顯示 ${list.length} / ${S.orders.length} 筆・${groups.length} 個取餐時段`;

    const ssel = $('#sortBy'); if (ssel) ssel.value = S.sort;

    $$('#list [data-toggle]').forEach((el) => {
      el.addEventListener('click', () => {
        const row = el.closest('.row');
        const d = $('.detail', row);
        const open = !row.classList.contains('open');
        row.classList.toggle('open', open);
        d.classList.toggle('hidden', !open);
      });
    });
  }

  /* 列印：全部展開 → 印完收回 */
  function setAllOpen(open) {
    $$('#list .row').forEach((r) => {
      r.classList.toggle('open', open);
      const d = $('.detail', r);
      if (d) d.classList.toggle('hidden', !open);
    });
  }
  function updatePrintSub() {
    const live = S.orders.filter((o) => !isCancelled(o));
    const amt = live.reduce((s, o) => s + num(o.total), 0);
    $('#printSub').textContent = `共 ${live.length} 筆・總金額 ${money(amt)}・列印時間 ${new Date().toLocaleString('zh-TW', { hour12: false })}`;
  }
  window.addEventListener('beforeprint', () => {
    if (document.body.classList.contains('sk-printing')) return;
    updatePrintSub();
    setAllOpen(true);
  });
  window.addEventListener('afterprint', () => { setAllOpen(false); });

  /* ───────────────────────── 匯出 CSV ───────────────────────── */
  function itemText(it) {
    let s = `${it.n} ×${it.q}`;
    if (it.fixed && it.fixed.length) s += `（附贈：${it.fixed.map((f) => f[0] + (f[1] > 1 ? '×' + f[1] : '')).join('、')}）`;
    if (it.add && it.add.length) s += `（加購：${it.add.map((f) => f[0] + '×' + f[1]).join('、')}）`;
    if (it.note) s += `（${it.note}）`;
    return s;
  }
  function csv() {
    const cols = ['訂單編號', '狀態', '取餐日期', '取餐時間', '取餐方式', '會員', '收件者', '手機', '餐點內容',
      '總金額', '付款方式', '付款狀態', '發票號碼', '發票載具', '統一編號', '公司名稱', '備註', '下單時間', '確認時間'];
    const rows = filtered().map((o) => [
      o.id, o.status, o.date, o.time, o.way, o.member, o.rcpt, o.phone,
      (o.items || []).map(itemText).join('；'), o.total, o.pay, o.payStatus,
      o.invoice, o.carrier, o.taxId, o.company, o.note, fmtDT(o.created), fmtDT(o.accepted),
    ]);
    const q = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    return '\ufeff' + [cols, ...rows].map((r) => r.map(q).join(',')).join('\r\n');
  }
  function download() {
    const blob = new Blob([csv()], { type: 'text/csv;charset=utf-8' });
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `饗帶走訂單_20270204-0205_${stamp}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ───────────────────────── 出餐彙總（比照內場出單） ───────────────────────── */
  function bump(g, name, qty) {
    const k = String(name || '').trim();
    if (!k) return;
    g[k] = (g[k] || 0) + num(qty);
  }
  const rowsOf = (map) => Object.entries(map).map(([name, qty]) => ({ name, qty }))
    .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));

  /* 套餐要拆成「每一道菜」逐道統計（師傅看套餐名稱不好出餐），
     加購、單點另列一組。 */
  function buildSummary() {
    const slots = {};
    S.orders.filter((o) => !isCancelled(o)).forEach((o) => {
      const key = `${o.date.replace(/-/g, '/')} ${o.time}`;
      const g = slots[key] || (slots[key] = { orders: 0, sets: 0, setDish: {}, extra: {} });
      g.orders += 1;
      (o.items || []).forEach((it) => {
        if (isFreePriced(it)) { bump(g.extra, it.n.replace(/^\[優惠餐點\]\s*/, ''), it.q); return; }
        const hasSet = (it.fixed && it.fixed.length) || (it.add && it.add.length);
        if (hasSet) {
          g.sets += num(it.q);
          (it.fixed || []).forEach((f) => bump(g.setDish, f[0], f[1] * num(it.q)));
          (it.add || []).forEach((f) => bump(g.extra, f[0], f[1] * num(it.q)));
        } else {
          bump(g.extra, it.n, it.q);       // 單點、飲料、提袋…
        }
      });
    });
    Object.keys(slots).forEach((k) => {
      slots[k].setRows = rowsOf(slots[k].setDish);
      slots[k].extraRows = rowsOf(slots[k].extra);
      slots[k].dishes = slots[k].setRows.reduce((s, r) => s + r.qty, 0) + slots[k].extraRows.reduce((s, r) => s + r.qty, 0);
    });
    return { slots, keys: Object.keys(slots).sort() };
  }
  function summaryHTML() {
    const k = buildSummary();
    const totalAll = k.keys.reduce((s, key) => s + k.slots[key].dishes, 0);
    const totalOrders = k.keys.reduce((s, key) => s + k.slots[key].orders, 0);
    const now = new Date().toLocaleString('zh-TW', { hour12: false });
    const rowHTMLsk = (r) => `<div class="sk-row"><span class="sk-name">${esc(r.name)}</span><span class="sk-qty">${r.qty}</span></div>`;
    const sections = k.keys.map((key) => {
      const g = k.slots[key];
      return `<section class="sk-slot">
          <h3 class="sk-slothead">${esc(key)}<span class="sk-slotmeta">${g.orders} 張${g.sets ? `・套餐 ${g.sets} 套` : ''}・共 ${g.dishes} 份</span></h3>
          ${g.setRows.length ? `<p class="sk-subhead">套餐菜色（每套逐道）</p>${g.setRows.map(rowHTMLsk).join('')}` : ''}
          ${g.extraRows.length ? `<p class="sk-subhead">${g.setRows.length ? '加購／單點／其他' : '單點'}</p>${g.extraRows.map(rowHTMLsk).join('')}` : ''}
          ${!g.setRows.length && !g.extraRows.length ? '<p class="sk-empty">（此為空）</p>' : ''}
        </section>`;
    }).join('');
    return `<div class="sk-head">
        <div>
          <p class="caps">Kitchen · 外帶</p>
          <h2>出餐彙總</h2>
          <p class="sk-sub">${esc(now)}・有效訂單 ${totalOrders} 張・共 ${totalAll} 道（套餐已逐道拆開，含附贈、加購）</p>
        </div>
        <div class="sk-actions">
          <button data-sk-print>列印</button>
          <button data-sk-close>關閉</button>
        </div>
      </div>
      <div class="sk-body">${k.keys.length ? sections : '<p class="sk-empty">目前沒有有效訂單</p>'}</div>`;
  }
  function openSummary() {
    const p = $('#summaryPanel');
    p.innerHTML = summaryHTML();
    p.classList.add('open');
    p.setAttribute('aria-hidden', 'false');
  }
  function closeSummary() {
    const p = $('#summaryPanel');
    p.classList.remove('open');
    p.classList.remove('sk-printing');
    document.body.classList.remove('sk-printing');
    p.setAttribute('aria-hidden', 'true');
  }

  /* ───────────────────────── 手動輸入訂單（菜色依 2027 年菜海報） ───────────────────────── */
  const MENU = {
    set: {
      name: '御饌泰饗圍爐宴', price: 6988,
      dishes: ['珍饌鮮貝海鮮涼拌', '清香檸檬石斑魚', '金香黃咖哩鮮大蝦', '金貝如意珍燴鮮蔬',
               '櫻蝦聚福魚鬆米糕', '鴻運秘醬炙烤肋排', '香茅烏骨雞湯', '泰豐盛鮑魚佛跳牆'],
    },
    addon: { name: '冠軍月亮蝦餅', price: 300 },        // 套餐加購價（團購價 $300；單點 $480）
    singles: [
      { name: '香茅烏骨雞湯', price: 1088 },
      { name: '泰豐盛鮑魚佛跳牆', price: 1288 },
      { name: '珍饌鮮貝海鮮涼拌', price: 988 },
      { name: '櫻蝦聚福魚鬆米糕', price: 768 },
      { name: '鴻運秘醬炙烤肋排', price: 988 },
      { name: '冠軍月亮蝦餅', price: 480, label: '冠軍月亮蝦餅（單點）' },
      { name: '塑膠提袋', price: 2 },
    ],
    times: ['11:00', '11:30', '12:00', '12:30', '13:00', '14:00', '14:30', '15:00', '15:30', '16:00'],
  };
  const M = { date: '2027-02-05', time: '15:30', set: 0, add: 0, singles: {}, rcpt: '', phone: '', pay: '到店付款', payStatus: '未付款', note: '' };

  function mTotal() {
    let t = M.set * MENU.set.price;
    if (M.set > 0) t += M.add * MENU.addon.price;
    MENU.singles.forEach((s, i) => { t += (M.singles[i] || 0) * s.price; });
    return t;
  }
  function stepper(key, qty, off) {
    return `<div class="flex items-center gap-1.5 ${off ? 'pointer-events-none opacity-25' : ''}"${key === 'add' ? ' data-omadd' : ''}>
        <button type="button" class="qty-btn" data-omq="${key}:-1" aria-label="減少">−</button>
        <span class="mono w-6 text-center text-[13px]" data-omv="${key}">${qty}</span>
        <button type="button" class="qty-btn" data-omq="${key}:1" aria-label="增加">+</button>
      </div>`;
  }

  function openOrderModal() {
    const box = $('#orderModalBox');
    box.innerHTML = `
      <div class="flex items-start justify-between gap-4 border-b border-[rgba(23,20,15,.12)] px-5 py-4">
        <div>
          <p class="caps">Manual Order</p>
          <h3 class="serif mt-1 text-[17px] tracking-[.14em]">手動輸入外帶訂單</h3>
        </div>
        <button type="button" data-om-close class="grid h-8 w-8 place-items-center text-ink/50 hover:text-ink" aria-label="關閉">✕</button>
      </div>
      <div class="px-5 py-4">
        <p class="text-[10.5px] leading-relaxed text-ink-mute">菜色與價格依「御饌泰饗圍爐宴」海報。手動訂單只存在這台裝置的瀏覽器，不會寫入饗帶走後台，也不會動到除夕訂單表。</p>

        <div class="mt-4 grid grid-cols-2 gap-3">
          <label class="block"><span class="field-label">取餐日期</span>
            <select id="omDate" class="field" style="font-size:13px">
              <option value="2027-02-04"${M.date === '2027-02-04' ? ' selected' : ''}>2027/02/04（四）</option>
              <option value="2027-02-05"${M.date === '2027-02-05' ? ' selected' : ''}>2027/02/05（五）</option>
            </select></label>
          <label class="block"><span class="field-label">取餐時間</span>
            <select id="omTime" class="field" style="font-size:13px">
              ${MENU.times.map((t) => `<option${M.time === t ? ' selected' : ''}>${t}</option>`).join('')}
            </select></label>
        </div>

        <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label class="block"><span class="field-label">收件者姓名 *</span>
            <input id="omRcpt" class="field" type="text" value="${esc(M.rcpt)}" placeholder="例：王小明"></label>
          <label class="block"><span class="field-label">手機 *</span>
            <input id="omPhone" class="field" type="tel" inputmode="numeric" value="${esc(M.phone)}" placeholder="09xxxxxxxx"></label>
        </div>
        <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label class="block"><span class="field-label">付款方式</span>
            <select id="omPay" class="field" style="font-size:13px">
              ${['到店付款', '信用卡', '儲值卡'].map((p) => `<option${M.pay === p ? ' selected' : ''}>${p}</option>`).join('')}
            </select></label>
          <label class="block"><span class="field-label">付款狀態</span>
            <select id="omPayStatus" class="field" style="font-size:13px">
              ${['未付款', '已付款'].map((p) => `<option${M.payStatus === p ? ' selected' : ''}>${p}</option>`).join('')}
            </select></label>
        </div>
        <label class="mt-3 block"><span class="field-label">備註</span>
          <input id="omNote" class="field" type="text" value="${esc(M.note)}" placeholder="例：石斑魚不要辣"></label>

        <div class="mt-6">
          <p class="caps">套餐</p>
          <div class="mt-2 border-t border-[rgba(23,20,15,.12)]">
            <div class="flex items-start justify-between gap-3 border-b border-[rgba(23,20,15,.08)] py-3">
              <div>
                <p class="text-[13px]">御饌泰饗圍爐宴 <span class="mono text-ink-mute">$6,988／套</span></p>
                <p class="mt-1 text-[10px] leading-relaxed text-ink-mute">6 菜 2 湯：${MENU.set.dishes.join('、')}</p>
              </div>
              ${stepper('set', M.set, false)}
            </div>
            <div class="flex items-start justify-between gap-3 border-b border-[rgba(23,20,15,.08)] py-3">
              <div>
                <p class="text-[13px]">加購 冠軍月亮蝦餅 <span class="mono text-ink-mute">$300／份</span></p>
                <p class="mt-1 text-[10px] text-ink-mute">套餐加購價（團購價）；需先有套餐。單點為 $480</p>
              </div>
              ${stepper('add', M.set > 0 ? M.add : 0, M.set === 0)}
            </div>
          </div>
        </div>

        <div class="mt-6">
          <p class="caps">單點</p>
          <div class="mt-2 border-t border-[rgba(23,20,15,.12)]">
            ${MENU.singles.map((s, i) => `
              <div class="flex items-center justify-between gap-3 border-b border-[rgba(23,20,15,.08)] py-2.5">
                <p class="text-[13px]">${esc(s.label || s.name)} <span class="mono text-ink-mute">$${s.price.toLocaleString('en-US')}</span></p>
                ${stepper('s' + i, M.singles[i] || 0, false)}
              </div>`).join('')}
          </div>
        </div>
      </div>
      <div class="sticky bottom-0 flex items-center justify-between gap-3 border-t border-[rgba(23,20,15,.12)] bg-[#F6F1E9] px-5 py-4">
        <div>
          <p class="text-[10px] tracking-[.22em] text-ink-mute">合計</p>
          <p id="omTotal" class="serif text-[22px] leading-tight">${money(mTotal())}</p>
        </div>
        <div class="flex gap-2">
          <button type="button" data-om-close class="btn btn-line px-4 py-2 text-[11px]">取消</button>
          <button type="button" id="omSubmit" class="btn btn-solid px-5 py-2 text-[11px]">加入訂單</button>
        </div>
      </div>`;
    $('#orderModal').style.display = 'flex';
    document.documentElement.style.overflow = 'hidden';
  }

  function closeOrderModal() {
    $('#orderModal').style.display = 'none';
    document.documentElement.style.overflow = '';
  }

  function refreshModalQty() {
    $$('#orderModalBox [data-omv]').forEach((el) => {
      const k = el.dataset.omv;
      el.textContent = k === 'set' ? M.set : k === 'add' ? M.add : (M.singles[Number(k.slice(1))] || 0);
    });
    const addWrap = $('#orderModalBox [data-omadd]');
    if (addWrap) {
      addWrap.classList.toggle('pointer-events-none', M.set === 0);
      addWrap.classList.toggle('opacity-25', M.set === 0);
      if (M.set === 0) { const el = addWrap.querySelector('[data-omv="add"]'); if (el) el.textContent = '0'; }
    }
    const tot = $('#omTotal'); if (tot) tot.textContent = money(mTotal());
  }

  let toastTimer = null;
  function showToast(text) {
    let el = $('#egToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'egToast';
      el.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:90;background:#17140F;color:#fff;padding:10px 22px;font-size:12px;letter-spacing:.12em;opacity:0;transition:opacity .35s ease;pointer-events:none';
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.style.opacity = '0'; }, 2600);
  }

  function submitManualOrder() {
    const name = ($('#omRcpt').value || '').trim();
    const phone = ($('#omPhone').value || '').replace(/\D/g, '');
    if (!name) { alert('請填寫收件者姓名'); $('#omRcpt').focus(); return; }
    if (!/^09\d{8}$/.test(phone)) { alert('手機請填 09xxxxxxxx（共 10 碼）'); $('#omPhone').focus(); return; }

    const items = [];
    if (M.set > 0) {
      items.push({
        n: MENU.set.name, p: MENU.set.price, q: M.set, a: MENU.set.price * M.set,
        fixed: MENU.set.dishes.map((d) => [d, 1]), add: [], note: '',
      });
    }
    if (M.set > 0 && M.add > 0) {
      items.push({ n: MENU.addon.name, p: MENU.addon.price, q: M.add, a: MENU.addon.price * M.add, fixed: [], add: [], note: '' });
    }
    MENU.singles.forEach((s, i) => {
      const q = M.singles[i] || 0;
      if (q > 0) items.push({ n: s.name, p: s.price, q, a: s.price * q, fixed: [], add: [], note: '' });
    });
    if (!items.length) { alert('請至少選一項餐點'); return; }

    const total = items.reduce((s, it) => s + it.a, 0);
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const created = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    const seq = S.orders.filter((o) => o.manual && o.date === M.date && o.time === M.time).length + 1;
    const order = {
      id: `MAN-${M.date.slice(5).replace('-', '')}-${M.time.replace(':', '')}-${pad(seq)}`,
      sn: '手動', date: M.date, time: M.time, way: '自取',
      member: '', rcpt: name, phone, memberPhone: phone,
      status: '已確認', pay: M.pay, payStatus: M.payStatus, total,
      items, note: ($('#omNote').value || '').trim(), kitchenNote: '',
      invoice: '', carrier: '', taxId: '', company: '',
      created, accepted: created, history: [], manual: true,
    };
    S.orders.unshift(order);
    saveManual();
    closeOrderModal();
    M.set = 0; M.add = 0; M.singles = {}; M.rcpt = ''; M.phone = ''; M.note = '';
    render();
    showToast(`已加入手動訂單 ${order.id}・${order.date.slice(5).replace('-', '/')} ${order.time}・${money(total)}`);
  }

  /* ───────────────────────── 啟動 ───────────────────────── */
  document.addEventListener('DOMContentLoaded', () => {
    $('#pwForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pw = $('#pwInput').value.trim();
      if (!pw) return;
      const btn = $('#pwForm button[type=submit]');
      btn.disabled = true; btn.textContent = '檢查中…';
      try {
        await verifyPw(pw);
        savePw(pw, $('#pwRemember').checked);
        $('#pwMsg').classList.add('hidden');
        S.pw = pw;
        showApp();
      } catch (err) {
        $('#pwMsg').textContent = err.code === 'bad_password'
          ? '密碼不正確' + (err.remaining != null ? `（還可嘗試 ${err.remaining} 次）` : '')
          : err.code === 'locked' ? '嘗試次數過多，請 15 分鐘後再試'
          : `無法連線：${err.message}`;
        $('#pwMsg').classList.remove('hidden');
      } finally {
        btn.disabled = false; btn.textContent = '進入看板';
      }
    });

    $('#btnLogout').addEventListener('click', () => { clearPw(); S.pw = ''; showLock(); });
    $('#btnExport').addEventListener('click', download);
    $('#btnPrint').addEventListener('click', () => { updatePrintSub(); window.print(); });
    $('#btnSummary').addEventListener('click', openSummary);

    // ── 手動輸入訂單
    $('#btnAddOrder').addEventListener('click', openOrderModal);
    const omBox = $('#orderModalBox');
    const syncModalInputs = (e) => {
      const id = e.target && e.target.id;
      if (id === 'omDate') M.date = e.target.value;
      else if (id === 'omTime') M.time = e.target.value;
      else if (id === 'omPay') M.pay = e.target.value;
      else if (id === 'omPayStatus') M.payStatus = e.target.value;
      else if (id === 'omRcpt') M.rcpt = e.target.value;
      else if (id === 'omPhone') M.phone = e.target.value;
      else if (id === 'omNote') M.note = e.target.value;
    };
    omBox.addEventListener('input', syncModalInputs);
    omBox.addEventListener('change', syncModalInputs);
    omBox.addEventListener('click', (e) => {
      const q = e.target.closest('[data-omq]');
      if (q) {
        const [key, d] = q.dataset.omq.split(':');
        const delta = Number(d);
        if (key === 'set') { M.set = Math.max(0, M.set + delta); if (M.set === 0) M.add = 0; }
        else if (key === 'add') { if (M.set > 0) M.add = Math.max(0, M.add + delta); }
        else if (key.startsWith('s')) { const i = Number(key.slice(1)); M.singles[i] = Math.max(0, (M.singles[i] || 0) + delta); }
        refreshModalQty();
        return;
      }
      if (e.target.closest('[data-om-close]')) { closeOrderModal(); return; }
      if (e.target.closest('#omSubmit')) submitManualOrder();
    });
    $('#orderModal').addEventListener('click', (e) => { if (e.target.id === 'orderModal') closeOrderModal(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && $('#orderModal').style.display === 'flex') closeOrderModal();
    });
    $('#list').addEventListener('click', (e) => {
      const del = e.target.closest('[data-del-manual]');
      if (!del) return;
      e.stopPropagation();
      const id = del.dataset.delManual;
      if (!confirm(`確定刪除手動訂單 ${id}？\n這筆只存在這台裝置，刪除後無法復原。`)) return;
      S.orders = S.orders.filter((o) => !(o.manual && o.id === id));
      saveManual();
      render();
      showToast(`已刪除 ${id}`);
    });
    $('#search').addEventListener('input', (e) => { S.q = e.target.value; render(); });
    $('#sortBy').addEventListener('change', (e) => { S.sort = e.target.value; render(); });
    $('#tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      S.filter = b.dataset.tab;
      render();
    });
    $('#summaryPanel').addEventListener('click', (e) => {
      if (e.target.closest('[data-sk-close]')) closeSummary();
      if (e.target.closest('[data-sk-print]')) {
        document.body.classList.add('sk-printing');
        $('#summaryPanel').classList.add('sk-printing');
        window.print();
      }
    });
    window.addEventListener('afterprint', () => {
      // 出餐彙總列印結束：回到看板（不自動關閉面板，讓使用者可再看）
      document.body.classList.remove('sk-printing');
    });

    const saved = loadPw();
    if (saved) {
      $('#pwInput').value = saved;
      verifyPw(saved)
        .then(() => { S.pw = saved; showApp(); })
        .catch(() => { clearPw(); showLock(); });
    } else {
      $('#pwInput').focus();
    }
  });
})();
