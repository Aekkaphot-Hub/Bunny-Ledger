/* เครื่องมือ: คำนวณภาษี VAT
   ก. ยังไม่จด VAT — ติดตามรายรับสะสมทั้งปีเทียบเกณฑ์ 1.8 ล้านบาท (เกินแล้วต้องจดภายใน 30 วัน)
   ข. จด VAT แล้ว — ประมาณภาษีขาย / ภาษีซื้อ / VAT ที่ต้องชำระรายเดือน (ภ.พ.30)
   ตัวเลขเป็นประมาณการจากข้อมูลในโปรแกรม (ยอดขายนับตามวันที่ส่งสินค้า) ควรยืนยันกับนักบัญชี */
(function (A) {
  const U = A.U, ui = A.ui, S = A.summary;
  const T = {};

  const inclVat = (amount, r) => amount * r / (1 + r); // VAT ที่รวมอยู่ในราคา
  /* รายรับที่ใช้นับเกณฑ์ / ฐานภาษีขาย */
  const revenueOf = (b, cfg) => (b.sales || 0) + (cfg.countOtherIncome ? b.otherIncome || 0 : 0);

  /* ก. เกณฑ์ 1.8 ล้าน: รายรับสะสมทั้งปี วันที่เกิน กำหนดจด และคาดการณ์ */
  let memo = {}; // หน้าหลัก เมนู และปฏิทินภาษีเรียกซ้ำบ่อย
  A.db.on(() => { memo = {}; });
  T.threshold = (year = U.today().slice(0, 4)) => {
    const key = `${year}|${U.today()}`;
    return memo[key] || (memo[key] = calcThreshold(year));
  };
  /* ต้องจด VAT หรือยัง: ดูปีก่อนด้วย (เช่น เกินเกณฑ์ ธ.ค. → กำหนดจดอยู่ใน ม.ค. ปีถัดไป) คืน null ถ้ายังไม่เกิน */
  T.mustRegister = () => {
    const y = +U.today().slice(0, 4);
    return [String(y - 1), String(y)].map((x) => T.threshold(x)).find((th) => th.crossDate) || null;
  };
  const calcThreshold = (year) => T.compute(year, S.bucket, revenueOf);
  /* ใช้ร่วมกับหน้า "เช็คยอดเพจ" (ส่งตัวรวมยอดของเพจเข้ามาแทน) */
  T.compute = (year, bucket, revenueOf) => {
    const cfg = A.settings().vat;
    const from = `${year}-01-01`, to = `${year}-12-31`;
    const today = U.today();
    let cum = 0;
    const months = bucket('month', from, to).map((b) => {
      const revenue = revenueOf(b, cfg);
      cum += revenue;
      return { from: b.from, label: U.thMonth(b.from), sales: b.sales, other: b.otherIncome, revenue, cum };
    });
    // รายรับสะสมรายวัน → วันแรกที่สะสมเกินเกณฑ์
    let c = 0, crossIdx = -1;
    const days = bucket('day', from, to).map((b, i) => {
      const revenue = revenueOf(b, cfg);
      c += revenue;
      if (crossIdx < 0 && U.round2(c) > cfg.threshold) crossIdx = i;
      return { date: b.from, sales: b.sales, other: b.otherIncome, revenue, cum: c };
    });
    const crossDate = crossIdx >= 0 ? days[crossIdx].date : null;
    const withData = days.filter((d) => d.revenue !== 0);
    const firstData = withData.length ? withData[0].date : null;
    const lastData = withData.length ? withData[withData.length - 1].date : null;
    const doneMonths = months.filter((m) => U.monthEnd(m.from) < today && m.revenue > 0).slice(-3);
    const avg = doneMonths.length ? U.sum(doneMonths, (m) => m.revenue) / doneMonths.length : 0;
    // คาดการณ์วันที่จะถึงเกณฑ์ จากยอดเฉลี่ยต่อวัน 90 วันล่าสุดที่มีข้อมูล
    let projected = null, estPast = null, dailyAvg = 0, rateDays = 0, yearEndEst = null, needPerDay = null;
    if (!crossDate && lastData && firstData <= today && year === today.slice(0, 4)) {
      const base = lastData > today ? today : lastData;
      const back = U.addDays(base, -89);
      const start = firstData > back ? firstData : back;
      rateDays = U.diffDays(start, base) + 1;
      dailyAvg = U.sum(days.filter((d) => d.date >= start && d.date <= base), (d) => d.revenue) / rateDays;
      const left = cfg.threshold - cum;
      const daysToYearEnd = U.diffDays(base, to);
      if (daysToYearEnd > 0) needPerDay = left / daysToYearEnd;
      if (dailyAvg > 0) {
        yearEndEst = cum + dailyAvg * daysToYearEnd;
        const at = U.addDays(base, Math.max(1, Math.ceil(left / dailyAvg))); // ต้อง "เกิน" เกณฑ์ จึงนับอย่างน้อยอีก 1 วัน
        if (at < today) estPast = at; // ข้อมูลยังไม่ล่าสุด: ตามอัตรานี้ยอดอาจถึงไปแล้ว
        else if (at.slice(0, 4) === year) projected = at;
      }
    }
    const pct = cfg.threshold ? cum / cfg.threshold : 0;
    return {
      year, cfg, months, days, total: cum, pct, avg, projected, estPast, dailyAvg, rateDays, yearEndEst, needPerDay, firstData, lastData, crossDate,
      deadline: crossDate ? U.addDays(crossDate, 30) : null,
      level: crossDate ? 'over' : pct >= 0.8 ? 'warn' : 'ok',
    };
  };

  /* ข. หลังจด VAT: ประมาณ VAT รายเดือน */
  T.monthly = (year = U.today().slice(0, 4)) => {
    const st = A.settings(), cfg = st.vat, r = cfg.rate;
    if (!cfg.registered) return [];
    const since = cfg.since || `${year}-01-01`;
    const exps = A.db.all('expenses').filter((e) => e.taxInvoice);
    return S.periods('month', `${year}-01-01`, `${year}-12-31`).map((p) => {
      const from = p.from < since ? since : p.from;
      if (from > p.to) return null;
      const b = S.range(from, p.to);
      const base = revenueOf(b, cfg);
      const out = cfg.priceIncludesVat ? inclVat(base, r) : base * r;
      const feeVat = cfg.feesHaveInvoice ? inclVat(b.fees || 0, r) : 0;
      const expList = exps.filter((e) => e.date >= from && e.date <= p.to);
      const expVat = U.sum(expList, (e) => inclVat(e.amount || 0, r));
      const due = U.addDays(U.addMonths(p.from, 1), (cfg.efiling ? 23 : 15) - 1);
      return { from: p.from, label: U.thMonth(p.from), partial: from !== p.from, base, out: U.round2(out), fees: b.fees, feeVat: U.round2(feeVat), exp: U.sum(expList, (e) => e.amount), expVat: U.round2(expVat), net: U.round2(out - feeVat - expVat), due };
    }).filter(Boolean);
  };

  // ---------- หน้าจอ ----------
  const state = { year: U.today().slice(0, 4) };
  A.pages.vat = {
    desc: 'ติดตามรายรับเทียบเกณฑ์จด VAT 1.8 ล้านบาท และประมาณภาษีมูลค่าเพิ่มรายเดือนหลังจดทะเบียน',
    render(el) { draw(el); },
  };

  function draw(el) {
    A.charts.reset();
    const th = T.threshold(state.year);
    const cfg = th.cfg;
    const mon = T.monthly(state.year);
    const thisYear = state.year === U.today().slice(0, 4);
    const left = Math.max(0, cfg.threshold - th.total);
    const daysLeft = th.deadline ? U.diffDays(U.today(), th.deadline) : null;
    const levelNotice = th.level === 'over'
      ? `<div class="notice red">${A.icon('alert')}<div><b>รายรับเกิน ${U.money0(cfg.threshold)} แล้ว เมื่อ ${U.thDate(th.crossDate)}</b> — ต้องยื่นจดทะเบียนภาษีมูลค่าเพิ่ม (ภ.พ.01) ภายใน <b>${U.thDate(th.deadline)}</b>${daysLeft != null ? (daysLeft >= 0 ? ` (เหลือ ${daysLeft} วัน)` : ` (<b>เลยกำหนดมาแล้ว ${-daysLeft} วัน</b>)`) : ''}${cfg.registered ? ' • คุณตั้งค่าว่าจดแล้ว' : ''}</div></div>`
      : th.level === 'warn'
        ? `<div class="notice warn">${A.icon('alert')}<div>รายรับถึง <b>${U.pct(th.pct)}</b> ของเกณฑ์แล้ว — เหลืออีก ${U.money(left)}${th.projected ? ` • คาดว่าจะเกินประมาณ <b>${U.thMonth(th.projected)}</b>` : ''} เตรียมเอกสารจด VAT ไว้ได้เลย</div></div>`
        : `<div class="notice ok">${A.icon('check')}<div>ยังไม่ถึงเกณฑ์ — เหลืออีก ${U.money(left)}${th.projected ? ` • ถ้ายอดขายเท่าช่วงนี้ คาดว่าจะเกินประมาณ ${U.thMonth(th.projected)}` : thisYear && th.dailyAvg > 0 && !th.estPast ? ' • ปีนี้น่าจะยังไม่เกินเกณฑ์' : ''}</div></div>`;
    const yearSum = mon.reduce((a, m) => ({ out: a.out + m.out, inp: a.inp + m.feeVat + m.expVat, net: a.net + m.net }), { out: 0, inp: 0, net: 0 });
    const curM = mon.find((m) => m.from === U.monthStart(U.today()));
    el.innerHTML = `
      <div class="row" style="margin-bottom:12px">
        <button class="icon-btn" id="y-prev">${A.icon('chevL')}</button>
        <h3 style="margin:0">ปี ${+state.year + 543}</h3>
        <button class="icon-btn" id="y-next">${A.icon('chevR')}</button>
        <span class="spacer"></span>
        <button class="btn ghost sm" id="vat-xl">${A.icon('download')} ส่งออก Excel</button>
      </div>
      <div class="grid g-2-1">
        <div>
          <div class="card">
            <div class="card-head"><h3>${A.icon('percent')} เกณฑ์จด VAT ${U.money0(cfg.threshold)}</h3><span class="sub">รายรับ ม.ค.–ธ.ค. ${+state.year + 543}</span></div>
            <div class="row" style="align-items:flex-end">
              <div><span class="muted small">รายรับสะสม</span><div style="font-family:var(--font-head);font-size:28px">${U.money(th.total)}</div></div>
              <span class="spacer"></span>
              <div class="right"><span class="muted small">ของเกณฑ์</span><div style="font-family:var(--font-head);font-size:22px">${U.pct(th.pct)}</div></div>
            </div>
            <div class="meter ${th.level === 'ok' ? '' : th.level} mt-s"><span style="width:${Math.min(100, th.pct * 100).toFixed(1)}%"></span></div>
            <div class="mt-s">${levelNotice}</div>
            <p class="small muted">นับจาก ยอดขายทุกแพลตฟอร์ม (ตามวันที่ส่งสินค้า)${cfg.countOtherIncome ? ' + รายรับอื่นๆ' : ''} • เฉลี่ย 3 เดือนล่าสุด ${U.money(th.avg)}/เดือน</p>
          </div>
          ${reachCard(th)}
          ${cfg.registered ? `<div class="card">
            <div class="card-head"><h3>${A.icon('receipt')} VAT รายเดือน (ภ.พ.30)</h3><span class="sub">จด VAT ตั้งแต่ ${U.thDate(cfg.since) || '-'} • อัตรา ${U.pct(cfg.rate, 0)}</span></div>
            <div class="kpis">
              ${ui.kpi({ label: 'VAT เดือนนี้ (ประมาณ)', value: curM ? U.money(curM.net) : '–', foot: curM ? `ภาษีขาย ${U.money0(curM.out)} − ภาษีซื้อ ${U.money0(curM.feeVat + curM.expVat)} • ยื่นภายใน ${U.thDate(curM.due)}` : 'ไม่มีข้อมูลเดือนนี้', icon: 'percent', tone: 'pink' })}
              ${ui.kpi({ label: `ทั้งปี ${+state.year + 543}`, value: U.money(yearSum.net), foot: `ภาษีขาย ${U.money0(yearSum.out)} • ภาษีซื้อ ${U.money0(yearSum.inp)}`, icon: 'calendar', tone: 'blue' })}
            </div>
            <div class="mt">${ui.table([
              { h: 'เดือน', v: (m) => m.label + (m.partial ? ' <span class="small muted">(นับตั้งแต่วันที่จด)</span>' : '') },
              { h: cfg.priceIncludesVat ? 'ยอดขาย (รวม VAT)' : 'ยอดขาย (ก่อน VAT)', cls: 'num', v: (m) => U.money(m.base) },
              { h: 'ภาษีขาย', cls: 'num', v: (m) => U.money(m.out) },
              { h: 'ภาษีซื้อ ค่าธรรมเนียม', cls: 'num', v: (m) => U.money(m.feeVat) },
              { h: 'ภาษีซื้อ รายจ่าย', cls: 'num', v: (m) => U.money(m.expVat) },
              { h: 'ต้องชำระ / (ขอคืน)', cls: 'num', v: (m) => `<b style="color:${m.net < 0 ? 'var(--mint-deep)' : 'inherit'}">${m.net < 0 ? `(${U.money(-m.net)})` : U.money(m.net)}</b>` },
              { h: 'ยื่นภายใน', v: (m) => U.thDate(m.due) },
            ], mon, { empty: 'ยังไม่มีข้อมูลหลังวันที่จด VAT ในปีนี้', foot: mon.length ? [{ v: 'รวม' }, { cls: 'num', v: U.money(U.sum(mon, (m) => m.base)) }, { cls: 'num', v: U.money(yearSum.out) }, { cls: 'num', v: U.money(U.sum(mon, (m) => m.feeVat)) }, { cls: 'num', v: U.money(U.sum(mon, (m) => m.expVat)) }, { cls: 'num', v: `<b>${U.money(yearSum.net)}</b>` }, { v: '' }] : null })}</div>
            <p class="small muted">ภาษีซื้อจากรายจ่าย นับเฉพาะรายการที่ติ๊ก "มีใบกำกับภาษี" ในหน้า <a href="#/expenses">บันทึกรายจ่าย</a>${cfg.feesHaveInvoice ? ' • ค่าธรรมเนียมแพลตฟอร์มถือว่ามีใบกำกับภาษีจากแพลตฟอร์ม' : ''}</p>
          </div>` : ''}
          <div class="card">
            <div class="card-head"><h3>${A.icon('calendar')} รายรับรายเดือน</h3></div>
            ${ui.table([
              { h: 'เดือน', v: (m) => m.label + (th.crossDate && th.crossDate.slice(0, 7) === m.from.slice(0, 7) ? ` <span class="badge b-red">เกินเกณฑ์ ${U.thDate(th.crossDate)}</span>` : '') },
              { h: 'ยอดขาย', cls: 'num', v: (m) => U.money(m.sales) },
              { h: 'รายรับอื่นๆ', cls: 'num', v: (m) => (cfg.countOtherIncome ? U.money(m.other) : '<span class="muted">ไม่นับ</span>') },
              { h: 'รวม', cls: 'num', v: (m) => `<b>${U.money(m.revenue)}</b>` },
              { h: 'สะสม', cls: 'num', v: (m) => U.money(m.cum) },
            ], th.months, { foot: [{ v: 'รวมทั้งปี' }, { cls: 'num', v: U.money(U.sum(th.months, (m) => m.sales)) }, { cls: 'num', v: cfg.countOtherIncome ? U.money(U.sum(th.months, (m) => m.other)) : '' }, { cls: 'num', v: `<b>${U.money(th.total)}</b>` }, { v: '' }] })}
          </div>
        </div>
        <div>
          <div class="card tone-mint">
            <div class="card-head"><h3>${A.icon('gear')} ตั้งค่า VAT</h3></div>
            <form id="vat-frm" class="form-grid vat-form" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr)">
              <label class="check" style="grid-column:1/-1"><input type="checkbox" name="registered" ${cfg.registered ? 'checked' : ''}> ร้านจดทะเบียน VAT แล้ว</label>
              <div class="field" style="grid-column:1/-1"><label>จด VAT ตั้งแต่วันที่</label><input class="input" type="date" name="since" value="${U.esc(cfg.since || '')}"></div>
              <div class="field"><label>อัตรา VAT (%)</label><input class="input" type="number" step="0.1" min="0" name="rate" value="${U.round2(cfg.rate * 100)}"></div>
              <div class="field"><label>เกณฑ์รายรับ (บาท/ปี)</label><input class="input" type="number" step="1000" min="0" name="threshold" value="${cfg.threshold}"></div>
              <label class="check" style="grid-column:1/-1"><input type="checkbox" name="priceIncludesVat" ${cfg.priceIncludesVat ? 'checked' : ''}> ราคาขายรวม VAT แล้ว (ภาษีขาย = ยอดขาย × 7/107)</label>
              <label class="check" style="grid-column:1/-1"><input type="checkbox" name="countOtherIncome" ${cfg.countOtherIncome ? 'checked' : ''}> นับรายรับอื่นๆ รวมเป็นรายรับด้วย</label>
              <label class="check" style="grid-column:1/-1"><input type="checkbox" name="feesHaveInvoice" ${cfg.feesHaveInvoice ? 'checked' : ''}> ค่าธรรมเนียมแพลตฟอร์มมีใบกำกับภาษี (นับเป็นภาษีซื้อ)</label>
              <label class="check" style="grid-column:1/-1"><input type="checkbox" name="efiling" ${cfg.efiling ? 'checked' : ''}> ยื่นออนไลน์ (ภ.พ.30 ภายในวันที่ 23 แทนวันที่ 15)</label>
              <div class="row" style="grid-column:1/-1"><span class="spacer"></span><button class="btn" type="submit" ${A.workspace && !A.workspace.can('settings') ? 'disabled' : ''}>${A.icon('check')} บันทึก</button></div>
            </form>
          </div>
          <div class="card">
            <div class="card-head"><h3>${A.icon('info')} สรุปกฎ VAT ที่ใช้คำนวณ</h3></div>
            <ol class="steps">
              <li><div>รายรับจากการขายเกิน <b>1.8 ล้านบาทต่อปี</b> ต้องยื่นจดทะเบียน VAT (ภ.พ.01) <b>ภายใน 30 วัน</b> นับจากวันที่รายรับเกิน</div></li>
              <li><div>อัตรา VAT <b>7%</b> (ครม. ขยายถึง 30 ก.ย. 2570) — แก้ได้ในตั้งค่าด้านบน</div></li>
              <li><div>หลังจด: ยื่น ภ.พ.30 ทุกเดือน ภายในวันที่ 15 ของเดือนถัดไป (ยื่นออนไลน์ได้ถึงวันที่ 23) แม้เดือนนั้นจะไม่มียอดขาย</div></li>
              <li><div>VAT ที่ต้องชำระ = ภาษีขาย − ภาษีซื้อ (ภาษีซื้อต้องมีใบกำกับภาษีเต็มรูป)</div></li>
            </ol>
            <p class="small muted">ตัวเลขเป็นการประมาณจากข้อมูลในโปรแกรม (ยอดขายนับตามวันที่ส่งสินค้า) — วันที่เกิดภาษีจริงและรายการที่ต้องนับ ควรยืนยันกับนักบัญชีหรือกรมสรรพากรก่อนยื่น</p>
          </div>
        </div>
      </div>`;
    el.querySelector('#y-prev').onclick = () => { state.year = String(+state.year - 1); draw(el); };
    el.querySelector('#y-next').onclick = () => { state.year = String(+state.year + 1); draw(el); };
    el.querySelector('#vat-frm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const rate = parseFloat(fd.get('rate'));
      const threshold = parseFloat(fd.get('threshold'));
      const vat = {
        ...cfg,
        registered: !!fd.get('registered'), since: String(fd.get('since') || ''),
        rate: isNaN(rate) ? cfg.rate : rate / 100, threshold: isNaN(threshold) ? cfg.threshold : threshold,
        priceIncludesVat: !!fd.get('priceIncludesVat'), countOtherIncome: !!fd.get('countOtherIncome'), feesHaveInvoice: !!fd.get('feesHaveInvoice'), efiling: !!fd.get('efiling'),
      };
      if (vat.registered && !vat.since) { ui.toast('ใส่วันที่จด VAT ด้วย', 'err'); return; }
      await A.saveSettings({ vat });
      ui.toast('บันทึกการตั้งค่า VAT แล้ว', 'ok');
      draw(el);
    };
    el.querySelector('#vat-xl').onclick = () => exportXl(th, mon);
  }

  /* การ์ด "ยอดถึงเกณฑ์วันที่เท่าไหร่": ถึงแล้วบอกวันจริง / ยังไม่ถึงบอกวันที่คาดการณ์ */
  function reachCard(th, { title = 'ยอดถึง', dayLink = (d) => `#/history?gran=day&d=${d}` } = {}) {
    const cfg = th.cfg;
    const amt = U.money0(cfg.threshold);
    const left = Math.max(0, cfg.threshold - th.total);
    const hero = (label, value, sub) => `<div><span class="muted small">${label}</span>
      <div style="font-family:var(--font-head);font-size:24px;line-height:1.35">${value}</div>
      ${sub ? `<div class="small muted">${sub}</div>` : ''}</div>`;
    const coverage = th.firstData
      ? (th.firstData > `${th.year}-01-07`
        ? `<div class="notice warn mt-s">${A.icon('info')}<div>มีข้อมูลตั้งแต่ <b>${U.thDate(th.firstData)}</b> ถึง ${U.thDate(th.lastData)} • ถ้ามียอดขายก่อนหน้านี้ที่ยังไม่ได้นำเข้า วันที่จริงจะเร็วกว่านี้</div></div>`
        : `<p class="small muted">นับจากข้อมูลที่นำเข้า ${U.thDate(th.firstData)} – ${U.thDate(th.lastData)}</p>`)
      : '';
    let body;
    if (th.crossDate) {
      const near = th.days.filter((d) => d.revenue !== 0 || d.date === th.crossDate);
      const at = near.findIndex((d) => d.date === th.crossDate);
      const day = near[at];
      body = `${hero('ยอดสะสมเกินเกณฑ์ในวันที่', U.thDateLong(th.crossDate), `ต้องยื่น ภ.พ.01 ภายใน ${U.thDate(th.deadline)}`)}
        <div class="kpis mt-s">
          ${ui.kpi({ label: 'สะสมก่อนวันนั้น', value: U.money(day.cum - day.revenue), foot: `ยังขาดอีก ${U.money(Math.max(0, cfg.threshold - (day.cum - day.revenue)))}`, icon: 'calendar', tone: 'blue' })}
          ${ui.kpi({ label: 'รายรับวันนั้น', value: U.money(day.revenue), foot: `ยอดขาย ${U.money0(day.sales)}`, icon: 'wallet', tone: 'mint' })}
          ${ui.kpi({ label: 'สะสมเมื่อจบวัน', value: U.money(day.cum), foot: `เกินเกณฑ์ ${U.money(day.cum - cfg.threshold)}`, icon: 'percent', tone: 'pink' })}
        </div>
        <div class="mt-s reach-tbl">${ui.table([
          { h: 'วันที่', v: (d) => `${dayLink ? `<a href="${dayLink(d.date)}">${U.thDate(d.date)}</a>` : U.thDate(d.date)}${d.date === th.crossDate ? ' <span class="badge b-red">ถึงเกณฑ์</span>' : ''}` },
          { h: 'รายรับวันนั้น', cls: 'num', v: (d) => U.money(d.revenue) },
          { h: 'สะสม', cls: 'num', v: (d) => `<b>${U.money(d.cum)}</b>` },
        ], near.slice(Math.max(0, at - 3), at + 4), { rowCls: (d) => (d.date === th.crossDate ? 'sel' : '') })}</div>`;
    } else if (!th.firstData) {
      body = `<p class="muted">ยังไม่มีรายรับของปี ${+th.year + 543}</p>`;
    } else if (th.year !== U.today().slice(0, 4)) {
      body = hero(`ปี ${+th.year + 543} ยอดไม่ถึงเกณฑ์`, U.money(th.total), `ต่ำกว่าเกณฑ์ ${U.money(left)}`);
    } else {
      const basis = `จากยอดเฉลี่ย ${U.money(th.dailyAvg)}/วัน (${U.num(th.rateDays)} วันล่าสุดที่มีข้อมูล)`;
      const main = th.projected
        ? hero('ยังไม่ถึงเกณฑ์ • คาดว่าจะถึงประมาณ', U.thDateLong(th.projected), `อีกประมาณ ${U.num(U.diffDays(U.today(), th.projected))} วัน ${basis}`)
        : th.estPast
          ? hero('ข้อมูลยังไม่ล่าสุด • ยอดอาจถึงเกณฑ์แล้วราว', U.thDateLong(th.estPast), `นำเข้าไฟล์ล่าสุดเพื่อหาวันที่จริง • ${basis}`)
          : hero('ถ้าขายเท่าช่วงนี้ ปีนี้จะยังไม่ถึงเกณฑ์', th.yearEndEst != null ? `คาดยอดสิ้นปี ${U.money(th.yearEndEst)}` : 'ยังคาดการณ์ไม่ได้', th.dailyAvg > 0 ? basis : '');
      body = `${main}
        <div class="kpis mt-s">
          ${ui.kpi({ label: 'เหลืออีก', value: U.money(left), foot: `จึงจะเกิน ${amt}`, icon: 'percent', tone: 'pink' })}
          ${ui.kpi({ label: 'ยอดเฉลี่ยต่อวัน', value: U.money(th.dailyAvg), foot: `${U.num(th.rateDays)} วันล่าสุดที่มีข้อมูล`, icon: 'wallet', tone: 'mint' })}
          ${th.needPerDay != null ? ui.kpi({ label: 'ต้องขายต่อวันให้ถึงในปีนี้', value: U.money(th.needPerDay), foot: 'เฉลี่ยจนถึง 31 ธ.ค.', icon: 'calendar', tone: 'blue' }) : ''}
        </div>`;
    }
    return `<div class="card">
      <div class="card-head"><h3>${A.icon('calendar')} ${title} ${amt} วันที่เท่าไหร่</h3><span class="sub">นับตามวันที่ส่งสินค้า</span></div>
      ${body}
      ${coverage}
    </div>`;
  }

  T.reachCard = reachCard;

  function exportXl(th, mon) {
    const y = +state.year + 543;
    const sheets = [{
      name: 'เกณฑ์ 1.8 ล้าน', title: `รายรับเทียบเกณฑ์จด VAT ปี ${y} — ${A.settings().shopName}`,
      sub: `รายรับสะสม ${U.money(th.total)} (${U.pct(th.pct)} ของเกณฑ์ ${U.money0(th.cfg.threshold)})${th.crossDate ? ` • เกินเกณฑ์ ${U.thDate(th.crossDate)} • ต้องจดภายใน ${U.thDate(th.deadline)}` : th.projected ? ` • คาดว่าจะถึงเกณฑ์ประมาณ ${U.thDate(th.projected)}` : ''}`,
      tables: [{ cols: [
        { h: 'เดือน', w: 18, t: 'text', v: (m) => m.label },
        { h: 'ยอดขาย', w: 16, t: 'money', v: (m) => U.round2(m.sales) },
        { h: 'รายรับอื่นๆ', w: 16, t: 'money', v: (m) => (th.cfg.countOtherIncome ? U.round2(m.other) : 0) },
        { h: 'รวม', w: 16, t: 'money', v: (m) => U.round2(m.revenue) },
        { h: 'สะสม', w: 16, t: 'money', v: (m) => U.round2(m.cum), },
      ], rows: th.months }],
    }];
    if (mon.length) sheets.push({
      name: 'VAT รายเดือน', title: `ประมาณการ VAT รายเดือน ปี ${y}`, sub: `อัตรา ${U.pct(th.cfg.rate, 0)} • ${th.cfg.priceIncludesVat ? 'ราคาขายรวม VAT' : 'ราคาขายก่อน VAT'} • ตัวเลขประมาณการ ควรยืนยันกับนักบัญชี`,
      tables: [{ fill: 'blue', cols: [
        { h: 'เดือน', w: 18, t: 'text', v: (m) => m.label },
        { h: 'ฐานภาษีขาย', w: 16, t: 'money', v: (m) => U.round2(m.base) },
        { h: 'ภาษีขาย', w: 14, t: 'money', v: (m) => m.out },
        { h: 'ค่าธรรมเนียมแพลตฟอร์ม', w: 18, t: 'money', v: (m) => U.round2(m.fees) },
        { h: 'ภาษีซื้อ ค่าธรรมเนียม', w: 16, t: 'money', v: (m) => m.feeVat },
        { h: 'รายจ่ายมีใบกำกับ', w: 16, t: 'money', v: (m) => U.round2(m.exp) },
        { h: 'ภาษีซื้อ รายจ่าย', w: 14, t: 'money', v: (m) => m.expVat },
        { h: 'ต้องชำระ (ติดลบ = ขอคืน)', w: 18, t: 'money', v: (m) => m.net },
        { h: 'ยื่นภายใน', w: 12, t: 'date', v: (m) => m.due },
      ], rows: mon }],
    });
    A.exportSheets(`ภาษีVAT_${A.settings().shopName}_${y}.xlsx`, sheets);
  }

  A.vat = T;
})(window.App);
