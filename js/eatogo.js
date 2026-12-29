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

  const S = { pw: '', orders: (SNAP.orders || []).slice(), filter: 'all', sort: 'time', q: '' };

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
  const dates = Array.from(new Set(S.orders.map((o) => o.date))).sort();
  function tabsList() {
    const all = [{ key: 'all', label: '全部', n: S.orders.length }];
    dates.forEach((d) => all.push({ key: d, label: d.replace(/-/g, '/'), n: S.orders.filter((o) => o.date === d).length }));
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
          <div class="sm:col-span-2 border-t border-[rgba(23,20,15,.08)] pt-2 text-[10px] tracking-[.06em] text-ink-mute">
            後台單號 ${esc(o.sn)}・總計 ${money(o.total)}・${esc(SNAP.source || '')}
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
    const d1 = live.filter((o) => o.date === dates[0]);
    const d2 = live.filter((o) => o.date === dates[1]);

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
