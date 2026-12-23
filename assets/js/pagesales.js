/* ยอดขายเพจ (Facebook / LINE ฯลฯ) — แยกขาดจาก Shopee / Lazada / TikTok
   ไฟล์ = รายงานพัสดุจากโปรแกรมจัดการเพจ ("Total Charge Detail": 1 แถว = 1 พัสดุ) มี 2 แบบตามบริษัทขนส่ง
   - เก็บใน pageSales (พัสดุ) และ pageFiles (ไฟล์ที่นำเข้า) ไม่ปนกับ orders / imports → ไม่ไปรวมในยอดร้าน
   - ไฟล์ไม่มีวันที่ในแต่ละแถว → ใช้วันที่จากชื่อไฟล์ (แก้ได้ก่อนบันทึก)
   - COD = 0 คือลูกค้าโอนมาก่อนแล้ว ไฟล์ไม่บอกยอดโอน ยกเว้นร้านจดไว้ท้ายชื่อผู้รับ เช่น "(1ช#330)" = โอนแล้ว 330
   - เก็บชื่อและที่อยู่ลูกค้า (เจ้าของร้านขอไว้ใช้ส่งออก Excel) + รหัสสินค้าที่จดไว้ท้ายชื่อ • ไม่เก็บเบอร์โทร อีเมล
   ไฟล์เงินเข้า ("Matching Tracking Number") = ยอด COD ที่โอนเข้าร้าน รายพัสดุ
   - เก็บเป็นรายการในไฟล์นั้นเอง (pageFiles kind 'pay') แล้วจับคู่กับพัสดุตามเลขพัสดุตอนแสดงผล
     → นำเข้าไฟล์เงินเข้าก่อนไฟล์พัสดุก็ได้ ลบไฟล์ก็แค่ลบไฟล์นั้น ไม่ต้องเพิ่มที่เก็บข้อมูลใน Firebase */
(function (A) {
  const U = A.U, S = A.summary, I = A.importers;
  const P = {};
  A.pageSales = P;

  /* ---------- อ่านไฟล์ ---------- */
  // ชื่อหัวคอลัมน์หลังตัดช่องว่าง/เครื่องหมาย (I.norm) — เทียบแบบ "ขึ้นต้นด้วย" เพราะแต่ละขนส่งเติมท้ายไม่เหมือนกัน
  const COLS = {
    tracking: ['trackingno', 'trackingnumber', 'เลขพัสดุ', 'หมายเลขพัสดุ'],
    page: ['page', 'เพจ'],
    consignee: ['consignee', 'ชื่อผู้รับ', 'ผู้รับ'],
    address: ['address', 'ที่อยู่'],
    itemType: ['itemtype'],
    weight: ['weight', 'น้ำหนัก'],
    cod: ['codamount', 'ยอดcod'],
    codFee: ['totalcodfee'],
    codVat: ['codvat'],
    area: ['พื้นที่พิเศษ'],
    ins: ['insurancefeeincvat'],
    freight: ['freight', 'ค่าขนส่ง'],
    charge: ['totalcharge'],
  };
  const SUM_COLS = { count: ['จำนวนที่ส่ง'], cod: ['รวมยอดcod'], freight: ['รวมค่าขนส่ง'], charge: ['totalcharge'] };
  const mapOf = (row, cols) => {
    const nh = row.map(I.norm), m = {};
    Object.entries(cols).forEach(([k, names]) => {
      let i = nh.findIndex((h) => names.includes(h));
      if (i < 0) i = nh.findIndex((h) => names.some((n) => h.startsWith(n)));
      if (i >= 0) m[k] = i;
    });
    return m;
  };
  const rowsOf = (ws) => { I.fixRange(ws); return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: false }); };
  const findTable = (wb, cols, need) => {
    for (const name of wb.SheetNames) {
      const rows = rowsOf(wb.Sheets[name]);
      for (let i = 0; i < Math.min(rows.length, 15); i++) {
        const m = mapOf(rows[i], cols);
        if (need.every((k) => m[k] != null)) return { rows: rows.slice(i + 1), m };
      }
    }
    return null;
  };
  const NEED = ['tracking', 'cod', 'charge'];
  // ไฟล์เงินเข้าบางรอบใช้หัว "Total Amount" แทน "Amount" (ยอดที่โอนของแต่ละพัสดุ)
  const PAY_COLS = { tracking: ['trackingno', 'trackingnumber', 'เลขพัสดุ'], amount: ['amount', 'totalamount', 'ยอดเงิน'], page: ['facebookpage', 'page'], consignee: ['recipientname', 'consignee', 'ชื่อผู้รับ'] };
  const PAY_SUM = { count: ['totalorder'], cod: ['codamount'], deduct: ['deduct'], total: ['totalamount'] };
  P.looksLike = (wb) => !!(findTable(wb, COLS, NEED) || findTable(wb, PAY_COLS, ['tracking', 'amount']));

  /* รหัสสินค้าที่ร้านจดไว้ท้ายชื่อผู้รับ: "ชื่อ (1ชทว*)" หรือ "ชื่อ 1ถป" — คืนเฉพาะส่วนรหัส ไม่คืนชื่อ */
  P.codeOf = (consignee) => {
    const s = String(consignee || '').replace(/\d{7,}/g, ' ').trim(); // กันเบอร์โทรที่ติดมากับชื่อ
    const m = s.match(/\(([^()]*)\)?\s*$/) || s.match(/([@#]?\d.*)$/);
    return m ? m[1].replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  };
  /* ชื่อผู้รับ = ส่วนหน้ารหัสสินค้า (ตัดรหัสท้ายชื่อและเบอร์โทรที่ติดมาออก) */
  P.nameOf = (consignee) => {
    const s = String(consignee || '').replace(/\s+/g, ' ').trim();
    const m = s.match(/\(([^()]*)\)?\s*$/) || s.match(/([@#]?\d.*)$/);
    return (m ? s.slice(0, m.index) : s).replace(/\d{7,}/g, '').trim().slice(0, 120);
  };
  P.noteAmount = (code) => { const m = String(code || '').match(/#\s*(\d[\d,]*(?:\.\d+)?)/); return m ? U.parseNumber(m[1]) : null; };
  P.stampOf = (filename) => {
    const m = String(filename || '').match(/(\d{4})-(\d{2})-(\d{2})(?:-(\d{2})-(\d{2}))?/);
    const date = m && U.parseDate(`${m[1]}-${m[2]}-${m[3]}`);
    return { date: date || '', stamp: date ? `${date} ${m[4] || '00'}:${m[5] || '00'}` : '' };
  };
  // ชื่อไฟล์จากโปรแกรมเพจขึ้นต้นด้วยอีเมลผู้ใช้ → ไม่ต้องเก็บ/แสดง
  P.cleanName = (filename) => String(filename || '').replace(/^[^\s@_]+@[^\s@_]+_/, '');

  P.readFile = async (file) => {
    const wb = await I.readBook(file);
    const t = findTable(wb, COLS, NEED);
    if (!t) {
      const p = findTable(wb, PAY_COLS, ['tracking', 'amount']);
      if (p) return readPay(file, wb, p);
      throw new Error('ไม่ใช่ไฟล์ของเพจ (ไฟล์พัสดุต้องมี Tracking No., COD Amount, Total Charge • ไฟล์เงินเข้าต้องมี Tracking No. และ Amount หรือ Total Amount)');
    }
    const { rows, m } = t;
    const num = (r, k) => (m[k] == null ? 0 : U.round2(U.parseNumber(r[m[k]]) || 0));
    const txt = (r, k) => (m[k] == null ? '' : String(r[m[k]] == null ? '' : r[m[k]]).trim());
    const by = new Map();
    let skipped = 0, repeated = 0;
    rows.forEach((r) => {
      const tracking = txt(r, 'tracking').toUpperCase();
      if (!/^[A-Z0-9-]{6,40}$/.test(tracking) || !/\d/.test(tracking)) { if (r.some((c) => c !== '')) skipped++; return; }
      if (by.has(tracking)) repeated++;
      const code = P.codeOf(txt(r, 'consignee'));
      const cod = num(r, 'cod');
      const rec = {
        tracking, page: txt(r, 'page') || 'ไม่ระบุ', code, cod,
        name: P.nameOf(txt(r, 'consignee')), address: txt(r, 'address').replace(/\s+/g, ' ').slice(0, 400),
        fileTransfer: cod > 0 ? null : P.noteAmount(code),
        codFee: num(r, 'codFee'), codVat: num(r, 'codVat'), freight: num(r, 'freight'), area: num(r, 'area'), ins: num(r, 'ins'), charge: num(r, 'charge'),
        weight: m.weight == null ? null : U.parseNumber(r[m.weight]), itemType: txt(r, 'itemType'),
      };
      by.set(tracking, rec);
    });
    const recs = [...by.values()];
    const { date, stamp } = P.stampOf(file.name);
    // ลายนิ้วมือไม่รวมชื่อ/ที่อยู่ → ไฟล์ที่นำเข้าก่อนเก็บชื่อที่อยู่ ยังได้รหัสไฟล์เดิม (นำเข้าซ้ำแล้วเติมให้ ไม่นับเพิ่ม)
    const lines = recs.map(({ name, address, ...r }) => JSON.stringify(r)).sort();
    const fp = (await I.fingerprint({ headers: [], headerIdx: -1, rows: lines })) || U.hash(lines.join('\n'));
    return { kind: 'parcels', recs, skipped, repeated, date, stamp, fp, fileId: 'pf_' + fp, name: P.cleanName(file.name), check: P.check(wb, recs) };
  };
  /* ไฟล์เงินเข้า: เก็บแค่ { t: เลขพัสดุ, a: ยอด, p: เพจ, c: รหัสสินค้าท้ายชื่อ } (ไม่เก็บชื่อผู้รับ เลขบัญชีธนาคาร)
     ต้องเป็น object — Firestore ไม่รับ array ซ้อน array */
  async function readPay(file, wb, { rows, m }) {
    const pays = [];
    let skipped = 0;
    rows.forEach((r) => {
      const tracking = String(r[m.tracking] == null ? '' : r[m.tracking]).trim().toUpperCase();
      const amount = U.parseNumber(r[m.amount]);
      if (!/^[A-Z0-9-]{6,40}$/.test(tracking) || !/\d/.test(tracking) || amount == null) { if (r.some((c) => c !== '')) skipped++; return; }
      const cell = (k) => (m[k] == null || r[m[k]] == null ? '' : String(r[m[k]]).trim());
      pays.push({ t: tracking, a: U.round2(amount), p: cell('page'), c: P.codeOf(cell('consignee')) });
    });
    const { date, stamp } = P.stampOf(file.name);
    const lines = pays.map((x) => `${x.t}|${x.a}`).sort(); // ลายนิ้วมือจากเลขพัสดุ + ยอด → ไฟล์เดิมได้รหัสเดิมเสมอ
    const fp = (await I.fingerprint({ headers: ['pay'], headerIdx: -1, rows: lines })) || U.hash('pay' + lines.join('\n'));
    const s = findTable(wb, PAY_SUM, ['count', 'cod', 'total']);
    const sr = s && s.rows[0];
    const get = (k) => (sr && s.m[k] != null ? U.parseNumber(sr[s.m[k]]) : null);
    const sum = U.round2(U.sum(pays, (x) => x.a));
    const deduct = get('deduct') || 0;
    const check = sr ? { list: [['จำนวนพัสดุ', get('count'), pays.length, 0], ['ยอด COD', get('cod'), sum, 0.011]].filter((x) => x[1] != null).map(([label, want, got, tol]) => ({ label, want, got, ok: Math.abs(want - got) <= tol })) } : null;
    if (check) check.ok = check.list.every((x) => x.ok);
    return { kind: 'pay', pays, skipped, date, stamp, fp, fileId: 'pf_' + fp, name: P.cleanName(file.name), check, sum, deduct, total: get('total') != null ? get('total') : U.round2(sum - deduct), recs: [] };
  }
  /* เทียบผลรวมทุกแถวกับหน้า Summary ในไฟล์เดียวกัน (ปัดเศษทีละแถว ต่างได้ไม่กี่สตางค์) */
  P.check = (wb, recs) => {
    const t = findTable(wb, SUM_COLS, ['cod', 'charge', 'count']);
    const r = t && t.rows[0];
    if (!r) return null;
    const get = (k) => (t.m[k] == null ? null : U.parseNumber(r[t.m[k]]));
    const tol = 0.011 + recs.length * 0.005;
    const list = [['จำนวนพัสดุ', get('count'), recs.length, 0], ['ยอด COD', get('cod'), U.sum(recs, (x) => x.cod), tol], ['ค่าขนส่ง', get('freight'), U.sum(recs, (x) => x.freight), tol], ['รวมที่ถูกหัก', get('charge'), U.sum(recs, (x) => x.charge), tol]]
      .filter((x) => x[1] != null).map(([label, want, got, t2]) => ({ label, want, got: U.round2(got), ok: Math.abs(want - got) <= t2 }));
    return { ok: list.every((x) => x.ok), list };
  };

  /* ---------- บันทึก ---------- */
  const idOf = (tracking) => 'pg:' + tracking;
  P.exists = (recs) => recs.filter((r) => A.db.get('pageSales', idOf(r.tracking))).length;
  /* 1 เลขพัสดุ = 1 รายการเสมอ → นำเข้าซ้ำหรือไฟล์ซ้อนกันก็ไม่นับเพิ่ม และนำเข้าไฟล์ไหนก่อนได้ผลเท่ากัน */
  P.commit = async (parsed, date) => {
    if (parsed.kind === 'pay') {
      const old = A.db.get('pageFiles', parsed.fileId);
      await A.db.put('pageFiles', { ...(old || {}), id: parsed.fileId, kind: 'pay', filename: parsed.name, date, stamp: parsed.stamp, rows: parsed.pays.length, pays: parsed.pays, sum: parsed.sum, deduct: parsed.deduct, total: parsed.total, at: Date.now(), deleted: false });
      const have = parsed.pays.filter((x) => A.db.get('pageSales', idOf(x.t))).length;
      return { created: 0, updated: 0, matched: have, unmatched: parsed.pays.length - have };
    }
    let created = 0, updated = 0;
    const recs = parsed.recs.map((r) => {
      const id = idOf(r.tracking);
      const cur = A.db.getRaw('pageSales', id);
      const alive = cur && !cur.deleted ? cur : null;
      if (alive) updated++; else created++;
      const files = alive ? alive.files || [] : [];
      const same = files.includes(parsed.fileId);
      const older = alive && !same && (alive.stamp || '') > (parsed.stamp || ''); // ไฟล์เก่ากว่า: ไม่ทับค่าธรรมเนียมจากไฟล์ใหม่
      const next = { ...(cur || { id, createdAt: Date.now() }), ...(older ? {} : { ...r, stamp: parsed.stamp || '' }), deleted: false };
      // ที่แก้เอง (วันที่ ยอดโอน โน้ต ตีกลับ) ไม่ถูกทับ • พัสดุที่อยู่หลายไฟล์ นับวันที่พบครั้งแรก
      if (!(cur && cur.dateManual)) next.date = alive && !same && alive.date < date ? alive.date : date;
      if (!(cur && cur.transferManual)) next.transfer = next.cod > 0 ? null : next.fileTransfer;
      if (older) { if (!next.name && r.name) next.name = r.name; if (!next.address && r.address) next.address = r.address; }
      next.files = [...new Set([...files, parsed.fileId])];
      return next;
    });
    await A.db.putMany('pageSales', recs);
    const old = A.db.get('pageFiles', parsed.fileId);
    await A.db.put('pageFiles', { ...(old || {}), id: parsed.fileId, filename: parsed.name, date, stamp: parsed.stamp, rows: recs.length, at: Date.now(), deleted: false });
    return { created, updated };
  };
  P.undoPlan = (ids) => {
    const del = [], keep = [];
    A.db.all('pageSales').forEach((r) => {
      if (!(r.files || []).some((f) => ids.includes(f))) return;
      const left = r.files.filter((f) => !ids.includes(f));
      if (left.length) keep.push({ ...r, files: left }); else del.push(r.id);
    });
    return { del, keep };
  };
  P.undo = async (ids) => {
    const p = P.undoPlan(ids);
    await A.db.removeMany('pageSales', p.del);
    await A.db.putMany('pageSales', p.keep);
    await A.db.removeMany('pageFiles', ids);
    return p;
  };

  /* รายการในไฟล์เงินเข้า — รุ่นแรกเก็บเป็น [เลขพัสดุ, ยอด, เพจ, รหัส] (ซิงก์ขึ้น Firestore ไม่ได้) อ่านได้ทั้งสองแบบ */
  P.payRows = (f) => (f.pays || []).map((x) => (Array.isArray(x) ? { t: x[0], a: x[1], p: x[2], c: x[3] } : x));
  /* แปลงไฟล์เงินเข้าที่บันทึกแบบเก่าในเครื่อง ก่อนเริ่มซิงก์ (เรียกจาก app.js ตอนเปิดแอป) */
  P.fixPays = async () => {
    const bad = A.db.raw('pageFiles').filter((f) => Array.isArray(f.pays) && f.pays.some(Array.isArray));
    if (bad.length) await A.db.putMany('pageFiles', bad.map((f) => ({ ...f, pays: P.payRows(f) })));
    return bad.length;
  };

  /* ---------- คำนวณ ---------- */
  /* เงินเข้ารายพัสดุ จากทุกไฟล์เงินเข้า • ไฟล์ช่วงซ้อนกันที่มีพัสดุเดิมยอดเดิม นับครั้งเดียว (วันที่แรกสุด) */
  let payMemo = null;
  A.db.on(() => { payMemo = null; });
  P.payIndex = () => {
    if (payMemo) return payMemo;
    const m = new Map();
    A.db.all('pageFiles').filter((f) => f.kind === 'pay').sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.stamp || '').localeCompare(b.stamp || '')).forEach((f) => {
      P.payRows(f).forEach(({ t, a: amount }) => {
        const list = m.get(t) || [];
        if (!list.some((x) => x.amount === amount)) list.push({ date: f.date, amount, file: f.id, filename: f.filename });
        m.set(t, list);
      });
    });
    payMemo = m;
    return m;
  };
  P.paysOf = (r) => P.payIndex().get(r.tracking) || [];
  P.paidIn = (r) => U.round2(U.sum(P.paysOf(r), (x) => x.amount));
  // in = เงิน COD เข้าครบ • diff = เข้าแต่ยอดไม่ตรง • wait = COD ยังไม่เข้า • direct = ลูกค้าโอนเข้าร้านเอง • none = ตีกลับ/ไม่มียอด
  P.PAY = { in: ['เงินเข้าแล้ว', 'b-green'], diff: ['ยอดเข้าไม่ตรง', 'b-red'], wait: ['ยังไม่เข้า', 'b-butter'], direct: ['โอนตรงเข้าร้าน', 'b-grey'], none: ['–', 'b-grey'] };
  P.payState = (r) => {
    const got = P.paidIn(r);
    if (got) return Math.abs(got - (r.void ? 0 : r.cod || 0)) < 0.01 ? 'in' : 'diff';
    if (r.void) return 'none';
    if (r.cod > 0) return 'wait';
    return r.transfer != null ? 'direct' : 'none';
  };
  P.KIND = { cod: ['COD', 'b-blue'], paid: ['โอนแล้ว', 'b-green'], unknown: ['ยังไม่ระบุยอดโอน', 'b-butter'], void: ['ตีกลับ / ยกเลิก', 'b-red'] };
  P.kind = (r) => (r.void ? 'void' : r.cod > 0 ? 'cod' : r.transfer != null ? 'paid' : 'unknown');
  P.sale = (r) => (r.void ? 0 : U.round2((r.cod || 0) + (r.transfer || 0)));
  P.net = (r) => U.round2(P.sale(r) - (r.charge || 0)); // ตีกลับก็ยังเสียค่าส่ง
  // ไปรษณีย์ไทย = เลขสากล 2 ตัวอักษร + 9 ตัวเลข + TH (เช่น EF123456789TH, WA123456789TH)
  P.courier = (r) => (/^[A-Z]{2}\d{9}TH$/.test(r.tracking) ? 'ไปรษณีย์' : /^TH\d/.test(r.tracking) ? 'Flash' : /^KEX|^KER/.test(r.tracking) ? 'KEX' : (r.tracking.match(/^[A-Z]+/) || [''])[0]);
  P.all = () => A.db.all('pageSales').sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.stamp || '').localeCompare(a.stamp || '') || a.tracking.localeCompare(b.tracking));
  P.totals = (rows) => {
    const t = { count: rows.length, sales: 0, cod: 0, transfer: 0, charge: 0, freight: 0, codFee: 0, net: 0, unknown: 0, voided: 0, codIn: 0, codWait: 0, waitCount: 0, diffCount: 0 };
    rows.forEach((r) => {
      const ps = P.payState(r);
      t.codIn += P.paidIn(r);
      if (ps === 'wait') { t.codWait += r.cod; t.waitCount++; }
      if (ps === 'diff') t.diffCount++;
      if (r.void) t.voided++; else { t.cod += r.cod || 0; t.transfer += r.transfer || 0; if (P.kind(r) === 'unknown') t.unknown++; }
      t.charge += r.charge || 0; t.freight += (r.freight || 0) + (r.area || 0) + (r.ins || 0); t.codFee += (r.codFee || 0) + (r.codVat || 0);
    });
    t.sales = t.cod + t.transfer; t.net = t.sales - t.charge;
    Object.keys(t).forEach((k) => { t[k] = U.round2(t[k]); });
    return t;
  };
  P.group = (rows, key) => {
    const m = new Map();
    rows.forEach((r) => { const k = key(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    return [...m.entries()].map(([k, list]) => ({ key: k, ...P.totals(list) }));
  };
  P.periods = (rows, gran) => P.group(rows.filter((r) => r.date), (r) => S.keyOf(gran, r.date)).map((x) => ({ ...x, label: S.periodOf(gran, x.key).label })).sort((a, b) => b.key.localeCompare(a.key));
  /* ยอดสะสมเทียบเกณฑ์ 1.8 ล้าน เฉพาะของเพจ (วิธีคิดเดียวกับหน้า VAT) */
  P.threshold = (year) => {
    const by = {};
    A.db.all('pageSales').forEach((r) => { if (r.date) by[r.date] = (by[r.date] || 0) + P.sale(r); });
    const bucket = (gran, from, to) => {
      const map = new Map(S.periods(gran, from, to).map((p) => [p.key, { ...p, sales: 0, otherIncome: 0 }]));
      Object.entries(by).forEach(([d, v]) => { if (d >= from && d <= to) map.get(S.keyOf(gran, d)).sales += v; });
      return [...map.values()];
    };
    return A.vat.compute(year, bucket, (b) => b.sales);
  };
})(window.App);
