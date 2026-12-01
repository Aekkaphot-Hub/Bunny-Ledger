/* หน้า: หน้าหลัก (ภาพรวมวันนี้) */
(function (A) {
  const U = A.U, ui = A.ui, S = A.summary, C = A.calc;

  A.pages.dashboard = {
    desc: '',
    render(el) {
      const st = A.settings();
      document.getElementById('page-desc').textContent = `สวัสดีค่ะ ${st.shopName} — มาดูยอดวันนี้กันเลย`;
      if (!A.db.count('orders') && !A.db.count('expenses')) {
        el.innerHTML = `<div class="card">${ui.empty('ยินดีต้อนรับสู่ Bunny Ledger!', 'เริ่มจากนำเข้าไฟล์ออเดอร์จาก Shopee / Lazada / TikTok หรือกดลองข้อมูลตัวอย่างเพื่อดูหน้าตาโปรแกรมก่อน',
          `<div class="row" style="justify-content:center"><a class="btn" href="#/import">${A.icon('import')} นำเข้าไฟล์</a>${!A.workspace || A.workspace.can('demo') ? `<button class="btn blue" id="demo-btn">${A.icon('sparkle')} ลองข้อมูลตัวอย่าง</button>` : ''}</div>`)}</div>`;
        const db = el.querySelector('#demo-btn'); if (db) db.onclick = async () => { const n = await A.demo.load(); ui.toast(`เพิ่มข้อมูลตัวอย่าง ${n} ออเดอร์แล้ว`, 'ok'); A.rerender(); };
        return;
      }
      const t = U.today();
      const day = S.range(t, t);
      const yday = S.range(U.addDays(t, -1), U.addDays(t, -1));
      const week = S.range(U.weekStart(t), t);
      const lastWeek = S.range(U.addDays(U.weekStart(t), -7), U.addDays(t, -7));
      const month = S.range(U.monthStart(t), t);
      const rec = C.receivables();
      const overdue = rec.filter((r) => r.overdue);
      const trk = C.tracking();
      const lateShip = trk.pendingShip.filter((x) => x.late);
      const backupAt = U.lsGet('bunny.lastBackupAt', 0);
      const syncing = A.sync && A.sync.isOn();
      const fileOn = A.filestore && A.filestore.status().state !== 'off';
      const needBackup = !syncing && !fileOn && A.db.count('orders') > 0 && Date.now() - backupAt > 7 * 864e5;
      const fin = !A.workspace || A.workspace.can('finance'); // พนักงาน: ไม่แสดงกำไร/รายจ่าย และไม่มีหน้าย้อนหลัง
      const costOn = A.costing && A.costing.active();
      const claimsN = A.claimsLib ? A.claimsLib.badge() : 0;
      const bankN = fin && A.bankLib ? A.bankLib.badge() : 0;
      const taxAl = fin && A.taxCal ? A.taxCal.alerts() : [];
      const h = (href) => (fin ? href : null);
      // เตือนเกณฑ์จด VAT 1.8 ล้าน (ถึง 80% / เกินแล้วแต่ยังไม่ได้ตั้งค่าว่าจด)
      const vt = fin && A.vat && !st.vat.registered ? A.vat.mustRegister() || A.vat.threshold(t.slice(0, 4)) : null;
      const vatNotice = !vt || vt.level === 'ok' ? '' : vt.level === 'over'
        ? `<div class="notice red">${A.icon('percent')}<div><b>รายรับปี${vt.year === t.slice(0, 4) ? 'นี้' : ` ${+vt.year + 543} `}เกิน ${U.money0(st.vat.threshold)} แล้ว</b> (${U.thDate(vt.crossDate)}) — ต้องจด VAT ภายใน ${U.thDate(vt.deadline)} • <a href="#/vat">ดูรายละเอียด</a></div></div><div class="mt-s"></div>`
        : `<div class="notice warn">${A.icon('percent')}<div>รายรับปีนี้ถึง ${U.pct(vt.pct)} ของเกณฑ์จด VAT แล้ว${vt.projected ? ` — คาดว่าจะเกินประมาณ ${U.thMonth(vt.projected)}` : ''} • <a href="#/vat">ดูรายละเอียด</a></div></div><div class="mt-s"></div>`;

      el.innerHTML = `
        ${A.demo.has() && (!A.workspace || A.workspace.can('demo')) ? `<div class="notice pink">${A.icon('sparkle')}<div>ตอนนี้มี <b>ข้อมูลตัวอย่าง</b> อยู่ — ลบได้ที่หน้า <a href="#/settings">ตั้งค่า</a> เมื่อพร้อมใช้ข้อมูลจริง</div></div><div class="mt-s"></div>` : ''}
        ${vatNotice}
        ${taxAl.length ? `<div class="notice ${taxAl.some((e) => e.state === 'overdue') ? 'red' : 'warn'}">${A.icon('clock')}<div><b>ภาษีที่ต้องยื่น</b> — ${taxAl.slice(0, 3).map((e) => `${U.esc(e.title)} ${e.state === 'overdue' ? `<b>เลยกำหนด ${-e.days} วัน</b>` : e.days === 0 ? '<b>วันนี้</b>' : `ภายใน ${U.thDate(e.date)} (อีก ${e.days} วัน)`}`).join(' • ')}${taxAl.length > 3 ? ` และอีก ${taxAl.length - 3} รายการ` : ''} • <a href="#/taxcal">ดูปฏิทินภาษี</a></div></div><div class="mt-s"></div>` : ''}
        ${claimsN ? `<div class="notice warn">${A.icon('alert')}<div><b>${claimsN} ออเดอร์</b> โดนเก็บค่าส่งเกิน/น้ำหนักเกิน หรือตีกลับโดนหักค่าส่ง ใน 45 วันล่าสุด — <a href="#/claims">ตรวจและยื่นเคลม</a></div></div><div class="mt-s"></div>` : ''}
        ${bankN ? `<div class="notice">${A.icon('bank')}<div>มีรอบโอนเงิน <b>${bankN} รอบ</b> ที่ยังไม่ได้ยืนยันว่าถึงบัญชีธนาคาร — <a href="#/bank">เช็กกับบัญชีธนาคาร</a></div></div><div class="mt-s"></div>` : ''}
        ${needBackup ? `<div class="notice warn">${A.icon('alert')}<div>ข้อมูลยังเก็บอยู่ในแอปอย่างเดียว — <a href="#/backup">ตั้งให้บันทึกลงไฟล์บนคอมอัตโนมัติ</a> หรือดาวน์โหลดไฟล์สำรองเก็บไว้ กันข้อมูลหายนะ</div></div><div class="mt-s"></div>` : ''}
        <div class="kpis">
          ${ui.kpi({ label: 'ยอดขายวันนี้ (ส่งแล้ว)', value: U.money(day.sales), foot: `ส่ง ${U.num(day.orders)} ออเดอร์ • ${ui.delta(day.sales, yday.sales)} จากเมื่อวาน`, icon: 'heart', tone: 'pink', href: h('#/history?gran=day') })}
          ${ui.kpi({ label: 'ยอดขายสัปดาห์นี้', value: U.money(week.sales), foot: `${U.num(week.orders)} ออเดอร์ • ${ui.delta(week.sales, lastWeek.sales)}`, icon: 'calendar', tone: 'blue', href: h('#/history?gran=week') })}
          ${ui.kpi({ label: 'ยอดขายเดือนนี้', value: U.money(month.sales), foot: `${U.num(month.orders)} ออเดอร์`, icon: 'pie', tone: 'mint', href: h('#/history?gran=month') })}
          ${!fin ? '' : ui.kpi({ label: costOn ? 'กำไรเดือนนี้ (หักต้นทุนแล้ว)' : 'กำไรเบื้องต้นเดือนนี้', value: U.money(month.profit), foot: costOn ? `ต้นทุนสินค้า ${U.money0(month.cogs)} • ค่าธรรมเนียม ${U.money0(month.fees)}${month.cogsMissing ? ` • <span class="delta-down">ขาดต้นทุน ${month.cogsMissing} ออเดอร์</span>` : ''}` : `หักค่าธรรมเนียม ${U.money0(month.fees)} • รายจ่าย ${U.money0(month.expenses)} • <a href="#/costs">ตั้งต้นทุนสินค้า</a>`, icon: 'sparkle', tone: 'butter', href: costOn ? '#/costs' : '#/reports' })}
          ${ui.kpi({ label: 'เงินรอเข้า (ลูกหนี้แพลตฟอร์ม)', value: U.money(U.sum(rec, (r) => r.amount)), foot: overdue.length ? `<span class="delta-down">เกินกำหนด ${overdue.length} ออเดอร์</span>` : `${rec.length} ออเดอร์ ยังไม่เกินกำหนด`, icon: 'moneybag', tone: 'blue', href: '#/receivables' })}
          ${ui.kpi({ label: 'พัสดุเกินกำหนดยังไม่ได้รับ', value: U.num(trk.notReceived.length) + ' ชิ้น', foot: `กำลังจัดส่ง ${trk.shipping.length} • ค้างส่ง ${lateShip.length}`, icon: 'truck', tone: trk.notReceived.length ? 'pink' : 'mint', href: '#/tracking?tab=notReceived' })}
          ${ui.kpi({ label: 'ออเดอร์รอจัดส่ง', value: U.num(trk.pendingShip.length), foot: lateShip.length ? `<span class="delta-down">เกิน ${st.shipLateDays} วัน ${lateShip.length} ออเดอร์</span>` : 'ไม่มีค้างนาน', icon: 'parcel', tone: 'butter', href: '#/tracking?tab=pendingShip' })}
          ${!fin ? '' : ui.kpi({ label: 'รายจ่ายเดือนนี้', value: U.money(month.expenses), foot: `เงินเข้าแล้วเดือนนี้ ${U.money0(month.received)}`, icon: 'receipt', tone: 'pink', href: '#/expenses' })}
        </div>

        <div class="grid g-1-2 mt">
          <div class="card">
            <div class="card-head"><h3>${A.icon('pie')} ยอดขายแยกแพลตฟอร์ม</h3><span class="sub">${U.thMonth(t)}</span></div>
            <div class="chart-box tall"><canvas id="c-pf"></canvas></div>
          </div>
          <div class="card">
            <div class="card-head"><h3>${A.icon('calendar')} ยอดขาย 14 วันล่าสุด</h3>${fin ? '<a class="small" href="#/history">ดูย้อนหลังทั้งหมด →</a>' : ''}</div>
            <div class="chart-box tall"><canvas id="c-14"></canvas></div>
          </div>
        </div>

        <div class="grid g3 mt">
          ${todoCard('ตามเงินที่ยังไม่เข้า', 'moneybag', 'blue', overdue.slice(0, 6).map((r) => ({ id: r.o.id, pf: r.o.platform, title: r.o.orderNo, sub: `เกินกำหนด ${r.overdueDays} วัน • ${U.money(r.amount)}` })), '#/receivables?tab=overdue', 'ไม่มีเงินค้างเกินกำหนด เยี่ยมมาก!')}
          ${todoCard('ตามพัสดุที่ลูกค้ายังไม่ได้รับ', 'truck', 'pink', trk.notReceived.slice(0, 6).map((x) => ({ id: x.o.id, pf: x.o.platform, title: x.o.orderNo, sub: `ส่งมาแล้ว ${x.age} วัน • ${x.o.trackingNo || 'ไม่มีเลขพัสดุ'}` })), '#/tracking?tab=notReceived', 'พัสดุทุกชิ้นยังอยู่ในเวลาปกติ')}
          ${todoCard('ออเดอร์ค้างส่ง', 'parcel', 'butter', lateShip.slice(0, 6).map((x) => ({ id: x.o.id, pf: x.o.platform, title: x.o.orderNo, sub: `สั่งมาแล้ว ${x.age} วัน • ${x.o.items || ''}` })), '#/tracking?tab=pendingShip', 'ไม่มีออเดอร์ค้างส่งนาน')}
        </div>`;

      el.querySelectorAll('.todo[data-id]').forEach((d) => { d.onclick = () => ui.orderModal(d.dataset.id); });

      const pies = S.pies(U.monthStart(t), t);
      A.charts.donut(el.querySelector('#c-pf'), pies.sales, { money: true, center: 'ยอดขายเดือนนี้', onClick: fin ? (k) => A.go(`history?gran=month&pf=${k}`) : null });
      const from14 = U.addDays(t, -13);
      const labels = S.periods('day', from14, t).map((p) => { const d = U.parseYmd(p.from); return `${d.getDate()} ${U.TH_MONTHS_S[d.getMonth()]}`; });
      const ds = A.PF_KEYS.map((k) => ({ label: A.PLATFORMS[k].name, color: A.PLATFORMS[k].color, data: S.bucket('day', from14, t, { platform: k }).map((b) => U.round2(b.sales)) }));
      A.charts.bars(el.querySelector('#c-14'), labels, ds, { stacked: true, onClick: fin ? (i) => A.go(`history?gran=day&d=${U.addDays(from14, i)}`) : null });
    },
  };

  function todoCard(title, icon, tone, items, href, emptyText) {
    return `<div class="card">
      <div class="card-head"><h3>${A.icon(icon)} ${title}</h3><a class="small" href="${href}">ทั้งหมด →</a></div>
      ${items.length ? `<div class="todo-list">${items.map((x) => `<div class="todo tone-${tone}" data-id="${U.esc(x.id)}">
        <span class="t-ic">${A.icon(icon)}</span>
        <div class="t-main"><b>${U.esc(x.title)}</b><small>${U.esc(x.sub)}</small></div>${ui.pf(x.pf)}</div>`).join('')}</div>`
        : `<div class="empty" style="padding:14px"><p>${A.icon('check')} ${emptyText}</p></div>`}
    </div>`;
  }
})(window.App);
