/* หน้า: เช็คยอดเพจ — ยอดขาย Facebook / LINE แยกขาดจากแพลตฟอร์ม (ข้อมูลและการคำนวณอยู่ใน pagesales.js) */
(function (A) {
  const U = A.U, ui = A.ui, P = A.pageSales;
  const TABS = [['list', 'รายการขาย'], ['sum', 'สรุปยอด'], ['pay', 'เงินเข้า'], ['vat', 'ยอดสะสม 1.8 ล้าน'], ['files', 'นำเข้าไฟล์']];
  const state = { tab: null, month: null, from: '', to: '', page: '', kind: '', pay: '', q: '', gran: 'day', year: U.today().slice(0, 4) };
  const picked = new Set(); // รายการที่ติ๊กไว้ (จำข้ามตัวกรอง)
  const pickedFiles = new Set();
  let queue = [];

  A.pages.pagesales = {
    desc: 'ยอดขายจากเพจ Facebook / LINE — แยกจาก Shopee Lazada TikTok ไม่รวมในยอดร้าน',
    render(el, params) {
      if (params.get('tab')) { state.tab = params.get('tab'); history.replaceState(null, '', '#/pagesales'); }
      draw(el);
    },
  };

  const payBadge = (r) => { const s = P.payState(r); if (s === 'none') return '<span class="muted">–</span>'; const [l, c] = P.PAY[s]; const ps = P.paysOf(r); return `${ps.length ? `<b>${ps.map((p) => U.thDate(p.date)).join(', ')}</b> ` : ''}<span class="badge ${c}">${s === 'in' ? U.money(P.paidIn(r)) : s === 'diff' ? `${l} ${U.money(P.paidIn(r))}` : l}</span>`; };
  const kindBadge = (r) => { const [l, c] = P.KIND[P.kind(r)]; return `<span class="badge ${c}">${l}</span>`; };
  const inPeriod = (r) => (state.month === 'custom' ? (!state.from || r.date >= state.from) && (!state.to || r.date <= state.to) : !state.month || (r.date || '').startsWith(state.month));
  const periodLabel = () => (state.month === 'custom' ? `${state.from ? U.thDate(state.from) : 'เริ่มต้น'} – ${state.to ? U.thDate(state.to) : 'ล่าสุด'}` : state.month ? U.thMonth(state.month + '-01') : 'ทุกวันที่');

  function draw(el) {
    const all = P.all();
    const months = [...new Set(all.map((r) => (r.date || '').slice(0, 7)).filter(Boolean))].sort().reverse();
    // เปิดครั้งแรก: เดือนล่าสุดที่มีข้อมูล • เดือนที่เลือกไว้ถูกลบไปแล้วก็กลับมาที่เดือนล่าสุด
    if (state.month == null || (state.month && state.month !== 'custom' && !months.includes(state.month))) state.month = months[0] || '';
    const ids = new Set(all.map((r) => r.id));
    [...picked].forEach((id) => { if (!ids.has(id)) picked.delete(id); });
    const tab = state.tab || (all.length ? 'list' : 'files');
    const pages = [...new Set(all.map((r) => r.page))].sort((a, b) => a.localeCompare(b, 'th'));
    if (state.page && !pages.includes(state.page)) state.page = '';
    const period = all.filter((r) => inPeriod(r) && (!state.page || r.page === state.page));
    const t = P.totals(period);
    const ranged = tab === 'list' || tab === 'sum';
    const blocked = A.sync && A.sync.blocked && A.sync.blocked().some((s) => s === 'pageSales' || s === 'pageFiles');
    el.innerHTML = `
      ${blocked ? `<div class="notice warn" style="margin-bottom:12px">${A.icon('alert')}<div>ข้อมูลเพจ<b>ยังอยู่ในเครื่องนี้เท่านั้น</b> ยังไม่ซิงก์ไปเครื่องอื่น — เจ้าของร้านต้องอัปเดต firestore.rules ใน Firebase Console ก่อน</div></div>` : ''}
      <div class="row" style="margin-bottom:14px">
        <div class="tabs">${TABS.map(([k, l]) => `<button class="tab ${tab === k ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
        <span class="spacer"></span>
        ${ranged ? `<select class="input" id="pg-month" aria-label="ช่วงเวลา"><option value="">ทุกวันที่</option>${months.map((m) => `<option value="${m}" ${state.month === m ? 'selected' : ''}>${U.thMonth(m + '-01')}</option>`).join('')}<option value="custom" ${state.month === 'custom' ? 'selected' : ''}>กำหนดช่วงเอง…</option></select>
        ${state.month === 'custom' ? `<input class="input" type="date" id="pg-from" aria-label="ตั้งแต่วันที่" value="${state.from}"> – <input class="input" type="date" id="pg-to" aria-label="ถึงวันที่" value="${state.to}">` : ''}
        <select class="input" id="pg-page" aria-label="เพจ"><option value="">ทุกเพจ</option>${pages.map((p) => `<option ${state.page === p ? 'selected' : ''}>${U.esc(p)}</option>`).join('')}</select>` : ''}
      </div>
      ${ranged && all.length ? `<div class="kpis" style="margin-bottom:18px">
        ${ui.kpi({ label: `ยอดขายเพจ (${periodLabel()})`, value: U.money(t.sales), foot: `${U.num(t.count)} พัสดุ${t.voided ? ` • ตีกลับ ${U.num(t.voided)}` : ''}`, icon: 'chat', tone: 'pink' })}
        ${ui.kpi({ label: 'เก็บเงินปลายทาง (COD)', value: U.money(t.cod), foot: `เงินเข้าแล้ว ${U.money(t.codIn)}${t.waitCount ? ` • <a href="#" id="pg-wait" class="delta-down">ยังไม่เข้า ${U.money(t.codWait)} (${U.num(t.waitCount)})</a>` : ''}${t.diffCount ? ` • <span class="delta-down">ยอดไม่ตรง ${U.num(t.diffCount)}</span>` : ''}`, icon: 'truck', tone: 'blue' })}
        ${ui.kpi({ label: 'ลูกค้าโอน', value: U.money(t.transfer), foot: t.unknown ? `<a href="#" id="pg-unk" class="delta-down">อีก ${U.num(t.unknown)} รายการยังไม่ระบุยอดโอน</a>` : '', icon: 'wallet', tone: 'mint' })}
        ${ui.kpi({ label: 'ค่าส่ง + ค่าธรรมเนียม COD', value: U.money(t.charge), foot: `ค่าส่ง ${U.money(t.freight)} • COD ${U.money(t.codFee)}`, icon: 'tag', tone: 'butter' })}
        ${ui.kpi({ label: 'เหลือหลังหักค่าส่ง', value: U.money(t.net), icon: 'moneybag', tone: 'mint' })}
      </div>` : ''}
      <div id="pg-body"></div>`;
    el.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { state.tab = b.dataset.tab; draw(el); }; });
    const on = (id, fn) => { const x = el.querySelector(id); if (x) x.onchange = () => { fn(x.value); draw(el); }; };
    on('#pg-month', (v) => {
      if (v === 'custom' && state.month !== 'custom') { const d = all.filter(inPeriod).map((r) => r.date).sort(); state.from = d[0] || ''; state.to = d[d.length - 1] || ''; }
      state.month = v;
    });
    on('#pg-from', (v) => { state.from = v; });
    on('#pg-to', (v) => { state.to = v; });
    on('#pg-page', (v) => { state.page = v; });
    const unk = el.querySelector('#pg-unk');
    if (unk) unk.onclick = (e) => { e.preventDefault(); state.tab = 'list'; state.kind = 'unknown'; state.pay = ''; state.q = ''; draw(el); };
    const wt = el.querySelector('#pg-wait');
    if (wt) wt.onclick = (e) => { e.preventDefault(); state.tab = 'list'; state.kind = ''; state.pay = 'wait'; state.q = ''; draw(el); };
    const body = el.querySelector('#pg-body');
    if (tab === 'files') drawFiles(el, body);
    else if (tab === 'pay') drawPay(el, body);
    else if (!all.length) {
      body.innerHTML = `<div class="card">${ui.empty('ยังไม่มียอดขายเพจ', 'นำเข้าไฟล์จากโปรแกรมจัดการเพจก่อน', '<button class="btn" id="pg-go">ไปนำเข้าไฟล์</button>')}</div>`;
      body.querySelector('#pg-go').onclick = () => { state.tab = 'files'; draw(el); };
    } else if (tab === 'sum') drawSum(el, body, period);
    else if (tab === 'vat') drawVat(el, body);
    else drawList(el, body, all, period);
  }

  /* ---------- รายการขาย + เลือกส่งออก ---------- */
  function drawList(el, body, all, period) {
    body.innerHTML = `<div class="card">
      <div class="row">
        <select class="input" id="pg-kind" aria-label="ประเภท"><option value="">ทุกประเภท</option>${Object.entries(P.KIND).map(([k, [l]]) => `<option value="${k}" ${state.kind === k ? 'selected' : ''}>${l} (${U.num(period.filter((r) => P.kind(r) === k).length)})</option>`).join('')}</select>
        <select class="input" id="pg-pay" aria-label="เงินเข้า"><option value="">เงินเข้า: ทั้งหมด</option>${['in', 'wait', 'diff', 'direct'].map((k) => `<option value="${k}" ${state.pay === k ? 'selected' : ''}>${P.PAY[k][0]} (${U.num(period.filter((r) => P.payState(r) === k).length)})</option>`).join('')}</select>
        <input class="input" id="pg-q" placeholder="ค้นหาเลขพัสดุ / รหัสสินค้า / โน้ต" value="${U.esc(state.q)}" style="width:250px">
      </div>
      <div id="pg-bar" class="pick-bar mt-s"></div>
      <div id="pg-list" class="mt-s"></div>
    </div>`;
    const list = body.querySelector('#pg-list'), bar = body.querySelector('#pg-bar');
    let rows = [];
    const refresh = () => draw(el);

    function drawRows() {
      const q = state.q.toLowerCase();
      rows = period.filter((r) => (!state.kind || P.kind(r) === state.kind) && (!state.pay || P.payState(r) === state.pay) && (!q || [r.tracking, r.code, r.note, r.page, r.name, r.address].some((x) => String(x || '').toLowerCase().includes(q))));
      list.innerHTML = ui.table([
        { h: '<input type="checkbox" id="pg-all" aria-label="เลือกทั้งหมด">', cls: 'pick', v: (r) => `<label><input type="checkbox" data-pick="${U.esc(r.id)}" aria-label="เลือก ${U.esc(r.tracking)}"></label>` },
        { h: 'วันที่', v: (r) => U.thDate(r.date) },
        { h: 'เพจ', cls: 'ell', v: (r) => U.esc(r.page) },
        { h: 'รหัสสินค้า', v: (r) => `<b>${U.esc(r.code || '–')}</b>${r.note ? `<div class="small muted">📝 ${U.esc(r.note)}</div>` : ''}` },
        { h: 'ลูกค้า', cls: 'cust', v: (r) => (r.name || r.address ? `<b>${U.esc(r.name || '–')}</b><div class="small muted" title="${U.esc(r.address || '')}">${U.esc(r.address || '')}</div>` : '<span class="muted">–</span>') },
        { h: 'เลขพัสดุ', v: (r) => `${U.esc(r.tracking)}<div class="small muted">${U.esc(P.courier(r))}</div>` },
        { h: 'ประเภท', v: kindBadge },
        { h: 'ยอดขาย', cls: 'num', v: (r) => (P.kind(r) === 'unknown' ? '<span class="muted">?</span>' : `<b>${U.money(P.sale(r))}</b>`) },
        { h: 'ค่าส่ง + COD', cls: 'num', v: (r) => U.money(r.charge) },
        { h: 'เหลือ', cls: 'num', v: (r) => (P.kind(r) === 'unknown' ? '<span class="muted">?</span>' : U.money(P.net(r))) },
        { h: 'เงินเข้า', v: payBadge },
      ], rows, { onRow: true, empty: 'ไม่มีรายการตามตัวกรองนี้', rowCls: (r) => (r.void ? 'void-row' : '') });
      ui.bindRows(list, rows, (r) => editOne(r.id, refresh));
      // แตะช่องติ๊ก (ทั้งเซลล์) = เลือก ไม่ใช่เปิดรายละเอียด
      list.querySelectorAll('td.pick').forEach((td) => td.addEventListener('click', (e) => e.stopPropagation()));
      list.querySelectorAll('[data-pick]').forEach((c) => { c.onchange = () => { if (c.checked) picked.add(c.dataset.pick); else picked.delete(c.dataset.pick); mark(); }; });
      const pa = list.querySelector('#pg-all');
      if (pa) pa.onchange = () => { rows.forEach((r) => (pa.checked ? picked.add(r.id) : picked.delete(r.id))); mark(); };
      mark();
    }
    function mark() {
      list.querySelectorAll('[data-pick]').forEach((c) => { c.checked = picked.has(c.dataset.pick); c.closest('tr').classList.toggle('sel', c.checked); });
      const n = rows.filter((r) => picked.has(r.id)).length;
      const pa = list.querySelector('#pg-all');
      if (pa) { pa.checked = !!n && n === rows.length; pa.indeterminate = !!n && n < rows.length; }
      const sel = all.filter((r) => picked.has(r.id));
      const t = P.totals(sel), hidden = sel.length - n;
      bar.classList.toggle('on', !!sel.length);
      bar.innerHTML = sel.length
        ? `<div><b>เลือก ${U.num(sel.length)} รายการ</b> • ยอดขาย ${U.money(t.sales)} • เหลือ ${U.money(t.net)}${hidden ? ` <span class="small muted">(${U.num(hidden)} รายการอยู่นอกตัวกรองนี้)</span>` : ''}</div>
          <span class="spacer"></span>
          <button class="btn mint sm" data-do="xl">${A.icon('download')} ส่งออก Excel ที่เลือก</button>
          <button class="btn ghost sm" data-do="edit">${A.icon('edit')} แก้ไขที่เลือก</button>
          <button class="btn ghost sm" data-do="clear">ล้างที่เลือก</button>`
        : `<div class="muted small">ติ๊กรายการที่ต้องการ แล้วส่งออกเป็น Excel เฉพาะที่เลือก • แสดง ${U.num(rows.length)} รายการ</div>`;
      bar.querySelectorAll('[data-do]').forEach((b) => {
        b.onclick = () => {
          if (b.dataset.do === 'clear') { picked.clear(); mark(); } else if (b.dataset.do === 'xl') exportDialog(sel); else editMany(sel, refresh);
        };
      });
    }
    body.querySelector('#pg-kind').onchange = (e) => { state.kind = e.target.value; drawRows(); };
    body.querySelector('#pg-pay').onchange = (e) => { state.pay = e.target.value; drawRows(); };
    const q = body.querySelector('#pg-q');
    q.oninput = U.debounce(() => { if (!q.isConnected) return; state.q = q.value.trim(); drawRows(); }, 200);
    drawRows();
  }

  const XL = [
    ['date', { h: 'วันที่', w: 12, t: 'date', v: (r) => r.date }],
    ['tracking', { h: 'เลขพัสดุ', w: 20, t: 'text', v: (r) => r.tracking }],
    ['page', { h: 'เพจ', w: 28, t: 'text', v: (r) => r.page }],
    ['code', { h: 'รหัสสินค้า', w: 18, t: 'text', v: (r) => r.code || '' }],
    ['name', { h: 'ชื่อลูกค้า', w: 26, t: 'text', v: (r) => r.name || '' }],
    ['address', { h: 'ที่อยู่ลูกค้า', w: 60, t: 'text', v: (r) => r.address || '' }],
    ['kind', { h: 'ประเภท', w: 18, t: 'text', v: (r) => P.KIND[P.kind(r)][0] }],
    ['cod', { h: 'COD', t: 'money', v: (r) => (r.void ? 0 : r.cod || 0) }],
    ['transfer', { h: 'โอน', t: 'money', v: (r) => (r.void ? 0 : r.transfer) }],
    ['sale', { h: 'ยอดขาย', t: 'money', v: (r) => (P.kind(r) === 'unknown' ? null : P.sale(r)) }],
    ['freight', { h: 'ค่าส่ง', t: 'money', v: (r) => U.round2((r.freight || 0) + (r.area || 0) + (r.ins || 0)) }],
    ['codFee', { h: 'ค่าธรรมเนียม COD (รวม VAT)', w: 18, t: 'money', v: (r) => U.round2((r.codFee || 0) + (r.codVat || 0)) }],
    ['charge', { h: 'รวมที่ถูกหัก', t: 'money', v: (r) => r.charge || 0 }],
    ['net', { h: 'เหลือหลังหักค่าส่ง', w: 18, t: 'money', v: (r) => (P.kind(r) === 'unknown' ? null : P.net(r)) }],
    ['payDate', { h: 'วันที่เงินเข้า', w: 14, t: 'text', v: (r) => P.paysOf(r).map((p) => U.thDate(p.date)).join(', ') }],
    ['payIn', { h: 'ยอดเงินเข้า', t: 'money', v: (r) => (P.paysOf(r).length ? P.paidIn(r) : null) }],
    ['payState', { h: 'สถานะเงินเข้า', w: 16, t: 'text', v: (r) => (P.payState(r) === 'none' ? '' : P.PAY[P.payState(r)][0]) }],
    ['weight', { h: 'น้ำหนัก (กก.)', w: 12, t: 'text', v: (r) => r.weight }],
    ['courier', { h: 'ขนส่ง', w: 10, t: 'text', v: (r) => P.courier(r) }],
    ['note', { h: 'โน้ต', w: 28, t: 'text', v: (r) => r.note || '' }],
  ];
  const XL_KEY = 'bunny.pagesales.cols';
  function exportDialog(sel) {
    const off = new Set(U.lsGet(XL_KEY, ['weight', 'courier'])); // จำคอลัมน์ที่เอาออกไว้
    ui.modal({
      title: `ส่งออก Excel ${U.num(sel.length)} รายการที่เลือก`,
      body: `<p class="small muted" style="margin-top:0">เลือกคอลัมน์ที่ต้องการในไฟล์</p>
        <div class="pick-cols">${XL.map(([k, c]) => `<label class="check"><input type="checkbox" data-col="${k}" ${off.has(k) ? '' : 'checked'}> ${c.h}</label>`).join('')}</div>`,
      actions: [{ label: 'ยกเลิก', cls: 'ghost' }, { label: `${A.icon('download')} ดาวน์โหลด`, cls: 'mint', onClick: async (_c, root) => {
        const want = new Set([...root.querySelectorAll('[data-col]:checked')].map((x) => x.dataset.col));
        if (!want.size) { ui.toast('เลือกอย่างน้อย 1 คอลัมน์', 'err'); return false; }
        U.lsSet(XL_KEY, XL.map(([k]) => k).filter((k) => !want.has(k)));
        const done = await P.exportXl(sel, [...want]);
        return done ? undefined : false;
      } }],
    });
  }
  P.exportXl = (sel, keys) => {
    const rows = sel.slice().sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.tracking.localeCompare(b.tracking));
    const t = P.totals(rows), d = rows.map((r) => r.date).filter(Boolean).sort();
    const from = d[0], to = d[d.length - 1];
    const sub = `${from ? `${U.thDate(from)} – ${U.thDate(to)} • ` : ''}${U.num(rows.length)} รายการที่เลือก${t.unknown ? ` • ${U.num(t.unknown)} รายการยังไม่ระบุยอดโอน (ช่องว่าง)` : ''}`;
    const shop = A.settings().shopName;
    // คอลัมน์แรกถูกใช้เขียนคำว่า "รวม" → ถ้าเป็นช่องตัวเลข ให้มีลำดับนำหน้า
    const cols = XL.filter(([k]) => keys.includes(k)).map(([, c]) => c);
    const idx = new Map(rows.map((r, i) => [r, i + 1]));
    return A.exportSheets(`ยอดขายเพจ_${shop}_${from || ''}_ถึง_${to || ''}.xlsx`, [
      { name: 'รายการที่เลือก', title: `ยอดขายเพจ — ${shop}`, sub, tables: [{ cols: [{ h: 'ลำดับ', w: 8, t: 'text', v: (r) => idx.get(r) }, ...cols], rows }] },
      { name: 'สรุปตามเพจ', title: 'สรุปตามเพจ (เฉพาะรายการที่เลือก)', sub, tables: [{ fill: 'blue', cols: [
        { h: 'เพจ', w: 30, t: 'text', v: (g) => g.key }, { h: 'พัสดุ', w: 10, t: 'int', v: (g) => g.count }, { h: 'COD', t: 'money', v: (g) => g.cod }, { h: 'โอน', t: 'money', v: (g) => g.transfer },
        { h: 'ยอดขาย', t: 'money', v: (g) => g.sales }, { h: 'รวมที่ถูกหัก', t: 'money', v: (g) => g.charge }, { h: 'เหลือหลังหักค่าส่ง', w: 18, t: 'money', v: (g) => g.net }],
      rows: P.group(rows, (r) => r.page).sort((a, b) => b.sales - a.sales) }] },
    ]);
  };

  /* ---------- แก้ไข ---------- */
  function editOne(id, refresh) {
    const r = A.db.get('pageSales', id);
    if (!r) return;
    const line = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    const files = (r.files || []).map((f) => A.db.get('pageFiles', f)).filter(Boolean).map((f) => f.filename);
    ui.modal({
      title: `พัสดุ ${r.tracking}`,
      body: `<dl class="kv">
          ${line('ลูกค้า', `<b>${U.esc(r.name || '–')}</b>${r.address ? `<div class="small">${U.esc(r.address)}</div>` : ''}`)}
          ${line('เพจ', U.esc(r.page))}${line('รหัสสินค้า', U.esc(r.code || '–'))}${line('ประเภท', kindBadge(r))}
          ${line('ยอด COD', U.money(r.cod))}
          ${line('ค่าส่ง', U.money(r.freight) + (r.area ? ` <span class="small muted">+ พื้นที่พิเศษ ${U.money(r.area)}</span>` : '') + (r.ins ? ` <span class="small muted">+ ประกัน ${U.money(r.ins)}</span>` : ''))}
          ${line('ค่าธรรมเนียม COD', `${U.money((r.codFee || 0) + (r.codVat || 0))} <span class="small muted">รวม VAT</span>`)}
          ${line('เงินเข้า', P.paysOf(r).length ? P.paysOf(r).map((p) => `${U.thDate(p.date)} <b>${U.money(p.amount)}</b> <span class="small muted">${U.esc(p.filename)}</span>`).join('<br>') + (P.payState(r) === 'diff' ? ` <span class="badge b-red">ไม่ตรงกับ COD ${U.money(r.cod)}</span>` : '') : payBadge(r))}
          ${line('รวมที่ถูกหัก', U.money(r.charge))}${line('น้ำหนัก', r.weight != null ? `${r.weight} กก.` : '–')}
          ${line('มาจากไฟล์', U.esc(files.join(', ') || '–'))}
        </dl>
        <div class="form-grid mt">
          <div class="field"><label>วันที่</label><input class="input" type="date" data-date value="${U.esc(r.date || '')}"></div>
          <div class="field"><label>ยอดที่ลูกค้าโอน (บาท)</label><input class="input" type="number" min="0" step="0.01" inputmode="decimal" data-tr value="${r.transfer != null ? r.transfer : ''}" placeholder="ยังไม่ระบุ"></div>
        </div>
        ${!r.transferManual && r.transfer != null && !(r.cod > 0) ? `<p class="small muted">อ่านยอดโอนจากรหัสท้ายชื่อ "${U.esc(r.code)}" — แก้ได้ถ้าไม่ตรง</p>` : ''}
        <div class="field mt-s"><label>โน้ต</label><input class="input" data-note maxlength="300" value="${U.esc(r.note || '')}"></div>
        <label class="check mt-s"><input type="checkbox" data-void ${r.void ? 'checked' : ''}> ตีกลับ / ยกเลิก (ไม่นับเป็นยอดขาย แต่ยังเสียค่าส่ง)</label>`,
      actions: [{ label: 'ยกเลิก', cls: 'ghost' }, { label: 'บันทึก', onClick: async (_c, root) => {
        const g = (s) => root.querySelector(s);
        const cur = A.db.get('pageSales', id);
        if (!cur) throw new Error('ไม่พบรายการนี้ (อาจถูกลบไปแล้ว)');
        const date = g('[data-date]').value;
        if (!date) { ui.toast('ใส่วันที่ก่อน', 'err'); return false; }
        const tr = amountOf(g('[data-tr]'));
        if (tr === false) return false;
        const next = { ...cur, note: g('[data-note]').value.trim(), void: g('[data-void]').checked };
        if (date !== cur.date) { next.date = date; next.dateManual = true; }
        if (tr !== (cur.transfer == null ? null : cur.transfer)) { next.transfer = tr; next.transferManual = true; }
        await A.db.put('pageSales', next);
        ui.toast('บันทึกแล้ว', 'ok'); refresh();
      } }],
    });
  }
  // คืน null = เว้นว่าง • false = กรอกไม่ถูก
  function amountOf(inp) {
    if (inp.value === '' && !(inp.validity && inp.validity.badInput)) return null;
    const n = parseFloat(inp.value);
    if (!isFinite(n) || n < 0) { ui.toast('ยอดโอนต้องเป็นตัวเลข 0 ขึ้นไป', 'err'); inp.focus(); return false; }
    return U.round2(n);
  }
  function editMany(sel, refresh) {
    const noCod = sel.filter((r) => !(r.cod > 0)).length;
    ui.modal({
      title: `แก้ไข ${U.num(sel.length)} รายการที่เลือก`,
      body: `<p class="small muted" style="margin-top:0">ช่องที่เว้นว่างไว้จะไม่เปลี่ยน</p>
        <div class="form-grid">
          <div class="field"><label>เปลี่ยนวันที่เป็น</label><input class="input" type="date" data-date></div>
          <div class="field"><label>ยอดโอนต่อรายการ (บาท)</label><input class="input" type="number" min="0" step="0.01" inputmode="decimal" data-tr ${noCod ? '' : 'disabled'}></div>
          <div class="field"><label>สถานะ</label><select class="input" data-st><option value="">— ไม่เปลี่ยน —</option><option value="void">ตีกลับ / ยกเลิก</option><option value="ok">ปกติ</option></select></div>
        </div>
        <p class="small muted">ยอดโอนใส่ให้เฉพาะรายการที่ไม่มี COD (${U.num(noCod)} รายการ) ยอดเท่ากันทุกรายการ</p>`,
      actions: [{ label: 'ยกเลิก', cls: 'ghost' }, { label: 'บันทึก', onClick: async (_c, root) => {
        const date = root.querySelector('[data-date]').value, st = root.querySelector('[data-st]').value;
        const tr = amountOf(root.querySelector('[data-tr]'));
        if (tr === false) return false;
        if (!date && !st && tr == null) { ui.toast('ยังไม่ได้เปลี่ยนอะไร', 'err'); return false; }
        const recs = sel.map((r) => A.db.get('pageSales', r.id)).filter(Boolean).map((r) => {
          const n = { ...r };
          if (date) { n.date = date; n.dateManual = true; }
          if (st) n.void = st === 'void';
          if (tr != null && !(r.cod > 0)) { n.transfer = tr; n.transferManual = true; }
          return n;
        });
        await A.db.putMany('pageSales', recs);
        ui.toast(`แก้ไข ${U.num(recs.length)} รายการแล้ว`, 'ok'); refresh();
      } }],
    });
  }

  /* ---------- สรุปยอด ---------- */
  function drawSum(el, body, period) {
    const cols = (h, label) => [
      { h, v: label }, { h: 'พัสดุ', cls: 'num', v: (g) => U.num(g.count) }, { h: 'COD', cls: 'num', v: (g) => U.money(g.cod) }, { h: 'โอน', cls: 'num', v: (g) => U.money(g.transfer) + (g.unknown ? `<div class="small muted">ยังไม่ระบุ ${U.num(g.unknown)}</div>` : '') },
      { h: 'ยอดขาย', cls: 'num', v: (g) => `<b>${U.money(g.sales)}</b>` }, { h: 'ค่าส่ง + COD', cls: 'num', v: (g) => U.money(g.charge) }, { h: 'เหลือ', cls: 'num', v: (g) => U.money(g.net) }];
    const t = P.totals(period);
    const foot = [{ v: 'รวม' }, { cls: 'num', v: U.num(t.count) }, { cls: 'num', v: U.money(t.cod) }, { cls: 'num', v: U.money(t.transfer) }, { cls: 'num', v: U.money(t.sales) }, { cls: 'num', v: U.money(t.charge) }, { cls: 'num', v: U.money(t.net) }];
    body.innerHTML = `
      <div class="card">
        <div class="card-head"><h3>${A.icon('calendar')} ยอดขายเพจตามช่วงเวลา</h3>
          <div class="tabs">${Object.entries(A.summary.GRAN).map(([k, l]) => `<button class="tab ${state.gran === k ? 'active' : ''}" data-gran="${k}">${l}</button>`).join('')}</div></div>
        ${ui.table(cols(A.summary.GRAN[state.gran], (g) => g.label), P.periods(period, state.gran), { foot, empty: 'ไม่มีข้อมูลในช่วงนี้' })}
      </div>
      <div class="card">
        <div class="card-head"><h3>${A.icon('chat')} แยกตามเพจ</h3></div>
        ${ui.table(cols('เพจ', (g) => U.esc(g.key)), P.group(period, (r) => r.page).sort((a, b) => b.sales - a.sales), { foot, empty: 'ไม่มีข้อมูลในช่วงนี้' })}
      </div>`;
    body.querySelectorAll('[data-gran]').forEach((b) => { b.onclick = () => { state.gran = b.dataset.gran; drawSum(el, body, period); }; });
  }

  /* ---------- ยอดสะสม 1.8 ล้าน (เฉพาะเพจ) ---------- */
  function drawVat(el, body) {
    const th = P.threshold(state.year), cfg = th.cfg;
    const inYear = P.all().filter((r) => (r.date || '').startsWith(state.year));
    const unknown = P.totals(inYear).unknown;
    body.innerHTML = `
      <div class="row" style="margin-bottom:12px"><button class="icon-btn" id="y-prev" title="ปีก่อนหน้า">${A.icon('chevL')}</button><h3 style="margin:0">ปี ${+state.year + 543}</h3><button class="icon-btn" id="y-next" title="ปีถัดไป">${A.icon('chevR')}</button></div>
      <div class="card">
        <div class="card-head"><h3>${A.icon('percent')} ยอดสะสมของเพจ เทียบเกณฑ์ ${U.money0(cfg.threshold)}</h3><span class="sub">เฉพาะยอดเพจ ไม่รวมแพลตฟอร์ม</span></div>
        <div class="row" style="align-items:flex-end">
          <div><span class="muted small">ยอดขายเพจสะสม</span><div style="font-family:var(--font-head);font-size:28px">${U.money(th.total)}</div></div><span class="spacer"></span>
          <div class="right"><span class="muted small">ของเกณฑ์</span><div style="font-family:var(--font-head);font-size:22px">${U.pct(th.pct)}</div></div>
        </div>
        <div class="meter ${th.level === 'ok' ? '' : th.level} mt-s"><span style="width:${Math.min(100, th.pct * 100).toFixed(1)}%"></span></div>
        ${unknown ? `<div class="notice warn mt-s">${A.icon('alert')}<div>มี ${U.num(unknown)} รายการที่ยังไม่ระบุยอดโอน — ยอดจริงสูงกว่านี้</div></div>` : ''}
        <div class="notice mt-s">${A.icon('info')}<div>ถ้าเพจกับร้านใน Shopee / Lazada / TikTok เป็น<b>เจ้าของคนเดียวกัน</b> สรรพากรนับรายรับทุกช่องทางรวมกัน ให้ดูคู่กับหน้า <a href="#/vat">คำนวณภาษี VAT</a> และยืนยันกับนักบัญชี</div></div>
      </div>
      ${A.vat.reachCard(th, { title: 'ยอดเพจถึง', dayLink: null })}
      <div class="card">
        <div class="card-head"><h3>${A.icon('calendar')} ยอดขายเพจรายเดือน</h3></div>
        ${ui.table([{ h: 'เดือน', v: (m) => m.label }, { h: 'ยอดขาย', cls: 'num', v: (m) => U.money(m.revenue) }, { h: 'สะสม', cls: 'num', v: (m) => `<b>${U.money(m.cum)}</b>` }], th.months)}
      </div>`;
    body.querySelector('#y-prev').onclick = () => { state.year = String(+state.year - 1); drawVat(el, body); };
    body.querySelector('#y-next').onclick = () => { state.year = String(+state.year + 1); drawVat(el, body); };
  }

  /* ---------- เงินเข้า: แต่ละรอบที่โอน COD เข้าร้าน ---------- */
  function drawPay(el, body) {
    const files = A.db.all('pageFiles').filter((f) => f.kind === 'pay').sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.stamp || '').localeCompare(a.stamp || ''));
    const have = new Set(A.db.all('pageSales').map((r) => r.tracking));
    const rows = files.map((f) => { const ps = P.payRows(f); const miss = ps.filter((x) => !have.has(x.t)); return { f, count: ps.length, miss, matched: ps.length - miss.length }; });
    const missing = rows.flatMap((x) => x.miss.map((y) => ({ t: y.t, a: y.a, page: y.p, code: y.c, f: x.f })));
    const old = missing.some((x) => x.page == null); // ไฟล์ที่นำเข้าก่อนมีช่องเพจ/รหัส
    const wait = P.all().filter((r) => P.payState(r) === 'wait');
    body.innerHTML = files.length ? `
      <div class="card">
        <div class="card-head"><h3>${A.icon('wallet')} รอบเงิน COD ที่โอนเข้าร้าน</h3><span class="sub">จากไฟล์เงินเข้าที่นำเข้า</span></div>
        ${ui.table([
          { h: 'วันที่เงินเข้า', v: (x) => `<b>${U.thDate(x.f.date)}</b>` },
          { h: 'พัสดุ', cls: 'num', v: (x) => U.num(x.count) },
          { h: 'ยอด COD', cls: 'num', v: (x) => U.money(x.f.sum) },
          { h: 'หัก', cls: 'num', v: (x) => (x.f.deduct ? U.money(x.f.deduct) : '–') },
          { h: 'โอนเข้าร้าน', cls: 'num', v: (x) => `<b>${U.money(x.f.total)}</b>` },
          { h: 'จับคู่กับพัสดุ', v: (x) => (x.miss.length ? `<span class="badge b-butter">${U.num(x.matched)} / ${U.num(x.count)}</span>` : `<span class="badge b-green">ครบ ${U.num(x.count)}</span>`) },
          { h: 'ไฟล์', cls: 'ell', v: (x) => `<span class="small muted">${U.esc(x.f.filename)}</span>` },
        ], rows, { foot: [{ v: 'รวม' }, { cls: 'num', v: U.num(U.sum(rows, (x) => x.count)) }, { cls: 'num', v: U.money(U.sum(files, (f) => f.sum)) }, { cls: 'num', v: U.money(U.sum(files, (f) => f.deduct || 0)) }, { cls: 'num', v: U.money(U.sum(files, (f) => f.total)) }, { v: '' }, { v: '' }] })}
      </div>
      ${missing.length ? `<div class="card">
        <div class="card-head"><h3>${A.icon('alert')} เงินเข้าแล้ว แต่ยังไม่มีพัสดุในโปรแกรม (${U.num(missing.length)})</h3></div>
        <div class="notice warn" style="margin-bottom:10px">${A.icon('info')}<div>นำเข้าไฟล์พัสดุของเลขเหล่านี้ แล้วจะจับคู่ให้เอง</div></div>
        ${old ? `<div class="notice mt-s" style="margin-bottom:10px">${A.icon('info')}<div>บางรายการยังไม่มีเพจและรหัส เพราะนำเข้าก่อนอัปเดตนี้ — นำเข้าไฟล์เงินเข้าเดิมอีกครั้งแล้วกด "บันทึกซ้ำ" (ยอดไม่นับเพิ่ม)</div></div>` : ''}
        ${ui.table([{ h: 'เลขพัสดุ', v: (x) => U.esc(x.t) }, { h: 'เพจ', cls: 'ell', v: (x) => U.esc(x.page || '–') }, { h: 'รหัส', v: (x) => `<b>${U.esc(x.code || '–')}</b>` }, { h: 'ยอดเงินเข้า', cls: 'num', v: (x) => U.money(x.a) }, { h: 'วันที่เงินเข้า', v: (x) => U.thDate(x.f.date) }], missing)}
      </div>` : ''}
      <div class="card">
        <div class="card-head"><h3>${A.icon('clock')} COD ที่ยังไม่เข้า (${U.num(wait.length)})</h3><span class="sub">รวม ${U.money(U.sum(wait, (r) => r.cod))}</span></div>
        ${ui.table([{ h: 'วันที่ส่ง', v: (r) => U.thDate(r.date) }, { h: 'อายุ', v: (r) => `<span class="badge ${U.diffDays(r.date, U.today()) > 14 ? 'b-red' : 'b-grey'}">${U.num(U.diffDays(r.date, U.today()))} วัน</span>` }, { h: 'เพจ', cls: 'ell', v: (r) => U.esc(r.page) }, { h: 'รหัสสินค้า', v: (r) => U.esc(r.code || '–') }, { h: 'เลขพัสดุ', v: (r) => U.esc(r.tracking) }, { h: 'ยอด COD', cls: 'num', v: (r) => U.money(r.cod) }], wait.slice().sort((a, b) => (a.date || '').localeCompare(b.date || '')), { onRow: true, empty: '🎉 เงิน COD เข้าครบทุกรายการ' })}
      </div>` : `<div class="card">${ui.empty('ยังไม่มีไฟล์เงินเข้า', 'นำเข้าไฟล์ "Matching Tracking Number" จากโปรแกรมจัดการเพจ ที่แท็บนำเข้าไฟล์', '<button class="btn" id="pg-go2">ไปนำเข้าไฟล์</button>')}</div>`;
    const go = body.querySelector('#pg-go2');
    if (go) go.onclick = () => { state.tab = 'files'; draw(el); };
    const cards = body.querySelectorAll('.card');
    const last = cards[cards.length - 1];
    if (files.length) ui.bindRows(last, wait.slice().sort((a, b) => (a.date || '').localeCompare(b.date || '')), (r) => editOne(r.id, () => draw(el)));
  }

  /* ---------- นำเข้าไฟล์ ---------- */
  const canDelete = () => !A.workspace || A.workspace.can('finance');
  function dupOf(it) {
    const p = it.parsed;
    if (!p) return null;
    const earlier = queue.slice(0, queue.indexOf(it)).find((x) => x.parsed && x.parsed.fp === p.fp);
    if (earlier) return `ข้อมูลเหมือนกับไฟล์ <b>${U.esc(earlier.parsed.name)}</b> ที่เลือกไว้ในรายการนี้`;
    const f = A.db.get('pageFiles', p.fileId);
    return f ? `ข้อมูลเหมือนกับไฟล์ <b>${U.esc(f.filename)}</b> ที่นำเข้าเมื่อ ${U.thDateTime(f.at)}` : null;
  }
  function drawFiles(el, body) {
    body.innerHTML = `<div class="grid g-2-1">
      <div>
        <label class="dropzone" id="pg-dz"><input type="file" id="pg-in" multiple accept=".csv,.xlsx,.xls" hidden>
          <img src="assets/img/bunny-logo.svg" alt=""><h3>ลากไฟล์ของเพจมาวางตรงนี้ หรือคลิกเพื่อเลือก</h3>
          <p class="muted">ไฟล์จากโปรแกรมจัดการเพจ (.xlsx) เลือกได้หลายไฟล์ • ไม่ปนกับไฟล์ของ Shopee Lazada TikTok</p></label>
        <div id="pg-queue" class="mt"></div>
      </div>
      <div><div class="card">
        <div class="card-head"><h3>${A.icon('clock')} ไฟล์เพจที่นำเข้าแล้ว</h3>${canDelete() ? `<button class="btn danger sm" id="pg-del">${A.icon('trash')} ลบไฟล์</button>` : ''}</div>
        <div id="pg-hist"></div>
      </div></div></div>`;
    const dz = body.querySelector('#pg-dz'), inp = body.querySelector('#pg-in');
    inp.onchange = () => { add([...inp.files]); inp.value = ''; };
    ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('over'); }));
    dz.addEventListener('drop', (e) => add([...e.dataTransfer.files]));
    async function add(files) {
      for (const file of files) {
        const it = { id: U.uid(), name: P.cleanName(file.name) };
        queue.push(it); drawQueue(el);
        try { it.parsed = await P.readFile(file); it.date = it.parsed.date; } catch (e) { console.error(e); it.error = e.message || String(e); }
        drawQueue(el);
      }
      if (queue.some((x) => files.length && dupOf(x))) ui.toast('นำเข้าซ้ำ: มีไฟล์ที่เคยนำเข้าแล้ว', 'err');
    }
    drawQueue(el); drawHist(el, body);
  }
  function drawQueue(el) {
    const box = el.querySelector('#pg-queue');
    if (!box) return;
    const size = (p) => (p.kind === 'pay' ? p.pays.length : p.recs.length);
    const ready = queue.filter((it) => it.parsed && size(it.parsed) && !it.saving && !dupOf(it));
    box.innerHTML = (ready.length > 1 ? `<div class="row" style="margin-bottom:12px"><span class="spacer"></span><button class="btn" id="pg-save-all">${A.icon('check')} บันทึกทุกไฟล์ที่ไม่ซ้ำ (${ready.length})</button></div>` : '') + queue.map((it) => {
      const x = `<button class="icon-btn" data-drop="${it.id}" title="เอาออก">${A.icon('x')}</button>`;
      if (it.error) return `<div class="card"><div class="card-head"><h3>${A.icon('file')} ${U.esc(it.name)}</h3>${x}</div><div class="notice red">${A.icon('alert')}<div>${U.esc(it.error)}</div></div></div>`;
      if (!it.parsed) return `<div class="card"><b>${U.esc(it.name)}</b> <span class="muted">กำลังอ่าน…</span></div>`;
      const p = it.parsed, dup = dupOf(it), old = P.exists(p.recs);
      if (p.kind === 'pay') return payCard(it, p, dup, x);
      const t = P.totals(p.recs.map((r) => ({ ...r, transfer: r.fileTransfer })));
      const bad = p.check && p.check.list.filter((c) => !c.ok);
      return `<div class="card"${dup ? ' style="border:2px solid var(--red)"' : ''}>
        <div class="card-head"><h3>${A.icon('file')} ${U.esc(it.name)}${dup ? ' <span class="badge b-red">นำเข้าซ้ำ</span>' : ''}</h3>${x}</div>
        ${dup ? `<div class="notice red" role="alert">${A.icon('alert')}<div><b style="font-size:16px">นำเข้าซ้ำ</b><br>${dup} • ถ้าบันทึกอีกครั้ง ยอดจะไม่นับเพิ่ม</div></div>` : ''}
        <div class="row mt-s">
          <div class="field"><label>วันที่ส่งของพัสดุในไฟล์นี้</label><input class="input" type="date" data-date="${it.id}" value="${U.esc(it.date || '')}"></div>
          <div class="small"><b>${U.num(p.recs.length)}</b> พัสดุ • COD <b>${U.money(t.cod)}</b> • โอน <b>${U.money(t.transfer)}</b> • ค่าส่ง+COD <b>${U.money(t.charge)}</b>
            ${t.unknown ? `<br><span class="delta-down">${U.num(t.unknown)} รายการไม่มี COD และไม่บอกยอดโอน — ใส่ยอดเองได้หลังบันทึก</span>` : ''}</div>
        </div>
        ${it.date ? '' : `<div class="notice warn mt-s">${A.icon('alert')}<div>ชื่อไฟล์ไม่มีวันที่ — เลือกวันที่ก่อนบันทึก</div></div>`}
        ${!p.recs.length ? `<div class="notice warn mt-s">${A.icon('alert')}<div>ไม่พบพัสดุในไฟล์นี้</div></div>` : ''}
        ${!dup && old ? `<div class="notice warn mt-s">${A.icon('info')}<div>มีเลขพัสดุที่เคยนำเข้าแล้ว ${U.num(old)} รายการ — จะไม่นับยอดเพิ่ม</div></div>` : ''}
        ${p.skipped || p.repeated ? `<div class="notice warn mt-s">${A.icon('info')}<div>${p.skipped ? `ข้าม ${U.num(p.skipped)} แถวที่ไม่มีเลขพัสดุ ` : ''}${p.repeated ? `เลขพัสดุซ้ำในไฟล์ ${U.num(p.repeated)} แถว (นับครั้งเดียว)` : ''}</div></div>` : ''}
        ${p.check && p.recs.length ? (bad.length
          ? `<div class="notice red mt-s">${A.icon('alert')}<div>ยอดไม่ตรงกับหน้า Summary ในไฟล์: ${bad.map((c) => `${c.label} รวมได้ ${U.num(c.got) === String(c.got) ? c.got : U.money(c.got)} แต่ในไฟล์เขียน ${c.want}`).join(' • ')}</div></div>`
          : `<div class="notice ok mt-s">${A.icon('check')}<div>ยอดรวมตรงกับหน้า Summary ในไฟล์ • เก็บชื่อและที่อยู่ลูกค้าไว้ในโปรแกรม (ไม่เก็บเบอร์โทร)</div></div>`) : ''}
        <div class="mt-s">${ui.table([{ h: 'เพจ', cls: 'ell', v: (r) => U.esc(r.page) }, { h: 'รหัสสินค้า', v: (r) => U.esc(r.code || '–') }, { h: 'เลขพัสดุ', v: (r) => U.esc(r.tracking) }, { h: 'COD', cls: 'num', v: (r) => U.money(r.cod) }, { h: 'โอน', cls: 'num', v: (r) => U.money(r.fileTransfer) }, { h: 'ถูกหัก', cls: 'num', v: (r) => U.money(r.charge) }], p.recs.slice(0, 5))}</div>
        <div class="row mt-s"><span class="spacer"></span><button class="btn${dup ? ' danger' : ''}" data-save="${it.id}" ${!p.recs.length || !it.date || it.saving ? 'disabled' : ''}>${A.icon('check')} ${dup ? 'บันทึกซ้ำ' : 'บันทึก'} ${U.num(p.recs.length)} รายการ</button></div>
      </div>`;
    }).join('');
    const get = (id) => queue.find((q) => q.id === id);
    box.querySelectorAll('[data-drop]').forEach((b) => { b.onclick = () => { queue = queue.filter((q) => q.id !== b.dataset.drop); drawQueue(el); }; });
    box.querySelectorAll('[data-date]').forEach((i) => { i.onchange = () => { get(i.dataset.date).date = i.value; drawQueue(el); }; });
    box.querySelectorAll('[data-save]').forEach((b) => { b.onclick = () => save(el, [get(b.dataset.save)]); });
    const sa = box.querySelector('#pg-save-all');
    if (sa) sa.onclick = () => save(el, ready);
  }
  /* การ์ดไฟล์เงินเข้า (ยอด COD ที่โอนเข้าร้าน) */
  function payCard(it, p, dup, x) {
    const have = new Set(A.db.all('pageSales').map((r) => r.tracking));
    const miss = p.pays.filter((x) => !have.has(x.t)).length;
    const bad = p.check && p.check.list.filter((c) => !c.ok);
    return `<div class="card"${dup ? ' style="border:2px solid var(--red)"' : ''}>
      <div class="card-head"><h3>${A.icon('wallet')} ${U.esc(it.name)} <span class="badge b-green">ไฟล์เงินเข้า</span>${dup ? ' <span class="badge b-red">นำเข้าซ้ำ</span>' : ''}</h3>${x}</div>
      ${dup ? `<div class="notice red" role="alert">${A.icon('alert')}<div><b style="font-size:16px">นำเข้าซ้ำ</b><br>${dup} • ถ้าบันทึกอีกครั้ง ยอดจะไม่นับเพิ่ม</div></div>` : ''}
      <div class="row mt-s">
        <div class="field"><label>วันที่เงินเข้า</label><input class="input" type="date" data-date="${it.id}" value="${U.esc(it.date || '')}"></div>
        <div class="small"><b>${U.num(p.pays.length)}</b> พัสดุ • ยอด COD <b>${U.money(p.sum)}</b>${p.deduct ? ` • หัก <b>${U.money(p.deduct)}</b>` : ''} • โอนเข้าร้าน <b>${U.money(p.total)}</b>
          ${miss ? `<br><span class="delta-down">${U.num(miss)} พัสดุยังไม่มีในโปรแกรม — นำเข้าไฟล์พัสดุของเลขเหล่านี้แล้วจะจับคู่ให้เอง</span>` : '<br>จับคู่กับพัสดุในโปรแกรมได้ครบ'}</div>
      </div>
      ${it.date ? '' : `<div class="notice warn mt-s">${A.icon('alert')}<div>ชื่อไฟล์ไม่มีวันที่ — เลือกวันที่เงินเข้าก่อนบันทึก</div></div>`}
      ${p.skipped ? `<div class="notice warn mt-s">${A.icon('info')}<div>ข้าม ${U.num(p.skipped)} แถวที่ไม่มีเลขพัสดุหรือยอดเงิน</div></div>` : ''}
      ${p.check ? (bad.length ? `<div class="notice red mt-s">${A.icon('alert')}<div>ยอดไม่ตรงกับหน้า Summary ในไฟล์: ${bad.map((c) => `${c.label} รวมได้ ${c.got} แต่ในไฟล์เขียน ${c.want}`).join(' • ')}</div></div>`
        : `<div class="notice ok mt-s">${A.icon('check')}<div>ยอดรวมตรงกับหน้า Summary ในไฟล์ • ไม่เก็บชื่อผู้รับและเลขบัญชีธนาคาร</div></div>`) : ''}
      <div class="row mt-s"><span class="spacer"></span><button class="btn${dup ? ' danger' : ''}" data-save="${it.id}" ${!p.pays.length || !it.date || it.saving ? 'disabled' : ''}>${A.icon('check')} ${dup ? 'บันทึกซ้ำ' : 'บันทึก'}เงินเข้า ${U.num(p.pays.length)} พัสดุ</button></div>
    </div>`;
  }
  async function save(el, items) {
    const list = items.filter((it) => it && it.parsed && !it.saving);
    if (list.some((it) => !it.date)) { ui.toast('เลือกวันที่ของไฟล์ก่อนบันทึก', 'err'); return; }
    list.forEach((it) => { it.saving = true; });
    drawQueue(el);
    let created = 0, updated = 0, last = '', pays = 0, missing = 0;
    try {
      for (const it of list) {
        const r = await P.commit(it.parsed, it.date);
        created += r.created; updated += r.updated;
        if (it.parsed.kind === 'pay') { pays += r.matched + r.unmatched; missing += r.unmatched; } else if (it.date > last) last = it.date;
        queue = queue.filter((q) => q !== it);
      }
      ui.toast(`นำเข้าแล้ว: ${created + updated ? `พัสดุใหม่ ${U.num(created)} • อัปเดต ${U.num(updated)}` : ''}${created + updated && pays ? ' • ' : ''}${pays ? `เงินเข้า ${U.num(pays)} พัสดุ${missing ? ` (ยังไม่มีพัสดุ ${U.num(missing)})` : ''}` : ''}`, 'ok');
      if (last) state.month = last.slice(0, 7);
      state.page = ''; state.kind = ''; state.pay = ''; state.q = '';
      state.tab = queue.length ? 'files' : last ? 'list' : 'pay'; // ไฟล์หมดแล้ว → ไปดูสิ่งที่เพิ่งนำเข้า
    } catch (e) { console.error(e); ui.toast('บันทึกไม่สำเร็จ: ' + (e.message || e), 'err'); list.forEach((it) => { it.saving = false; }); }
    if (el.isConnected) draw(el);
  }

  function drawHist(el, body) {
    const box = body.querySelector('#pg-hist');
    const all = A.db.all('pageFiles').sort((a, b) => (b.stamp || b.date || '').localeCompare(a.stamp || a.date || ''));
    [...pickedFiles].forEach((id) => { if (!all.some((f) => f.id === id)) pickedFiles.delete(id); });
    const del = canDelete();
    box.innerHTML = all.length ? `<div class="todo-list">${all.map((f) => `<label class="todo tone-blue" style="cursor:${del ? 'pointer' : 'default'}">
      ${del ? `<input type="checkbox" data-f="${U.esc(f.id)}" ${pickedFiles.has(f.id) ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--pink-deep);flex:none">` : ''}
      <span class="t-ic">${A.icon(f.kind === 'pay' ? 'wallet' : 'file')}</span>
      <div class="t-main"><b title="${U.esc(f.filename)}">${U.esc(f.filename)}</b><small>${f.kind === 'pay' ? `เงินเข้า ${U.thDate(f.date)} • ${U.num(f.rows)} พัสดุ ${U.money(f.total)}` : `วันที่ส่ง ${U.thDate(f.date)} • ${U.num(f.rows)} พัสดุ`} • นำเข้า ${U.thDateTime(f.at)}</small></div></label>`).join('')}</div>` : '<p class="muted small">ยังไม่เคยนำเข้าไฟล์ของเพจ</p>';
    box.querySelectorAll('[data-f]').forEach((c) => { c.onchange = () => { if (c.checked) pickedFiles.add(c.dataset.f); else pickedFiles.delete(c.dataset.f); }; });
    const b = body.querySelector('#pg-del');
    if (b) b.onclick = () => deleteFiles();
  }
  /* ลบไฟล์ต้องยืนยันด้วยรหัสผ่าน เหมือนหน้านำเข้าข้อมูล */
  function deleteFiles() {
    if (!pickedFiles.size) { ui.toast('ติ๊กเลือกไฟล์ก่อน แล้วกดลบ', 'err'); return; }
    const user = A.sync && A.sync.user();
    if (!user || !user.email) { ui.toast('ต้องเข้าสู่ระบบก่อน จึงจะลบไฟล์ได้', 'err'); return; }
    const ids = [...pickedFiles], p = P.undoPlan(ids);
    const payN = U.sum(ids.map((id) => A.db.get('pageFiles', id)).filter((f) => f && f.kind === 'pay'), (f) => f.rows);
    ui.modal({
      title: `ลบไฟล์เพจ ${ids.length} ไฟล์`,
      body: `<div class="notice red">${A.icon('alert')}<div>${p.del.length || !payN ? `<b>ลบรายการขาย ${U.num(p.del.length)} รายการ</b> รวมยอดโอนและโน้ตที่ใส่เอง` : ''}${payN ? `${p.del.length ? ' • ' : ''}<b>ลบยอดเงินเข้า ${U.num(payN)} พัสดุ</b> (พัสดุยังอยู่ กลับเป็นยังไม่เข้า)` : ''}${p.keep.length ? ` • อีก ${U.num(p.keep.length)} รายการยังอยู่ เพราะมีในไฟล์อื่นด้วย` : ''}</div></div>
        <div class="field mt"><label>รหัสผ่านของ <b>${U.esc(user.email)}</b> เพื่อยืนยันการลบ</label><input class="input" type="password" data-pw autocomplete="current-password"></div>
        <div class="auth-err hidden" data-err></div>`,
      actions: [{ label: 'ยกเลิก', cls: 'ghost' }, { label: `${A.icon('trash')} ยืนยันลบ`, cls: 'danger', onClick: async (_c, root) => {
        const err = root.querySelector('[data-err]'); err.classList.add('hidden');
        try { await A.sync.reauth(root.querySelector('[data-pw]').value); } catch (e) { err.textContent = e.message; err.classList.remove('hidden'); return false; }
        const r = await P.undo(ids); pickedFiles.clear();
        ui.toast(`ลบแล้ว ${U.num(r.del.length)} รายการ`, 'ok'); A.rerender();
      } }],
    });
  }
})(window.App);
