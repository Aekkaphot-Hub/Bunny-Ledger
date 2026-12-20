/* ยอดขายเพจ (Facebook / LINE ฯลฯ) — แยกขาดจาก Shopee / Lazada / TikTok
   ไฟล์ = รายงานพัสดุจากโปรแกรมจัดการเพจ ("Total Charge Detail": 1 แถว = 1 พัสดุ) มี 2 แบบตามบริษัทขนส่ง
   - เก็บใน pageSales (พัสดุ) และ pageFiles (ไฟล์ที่นำเข้า) ไม่ปนกับ orders / imports → ไม่ไปรวมในยอดร้าน
   - ไฟล์ไม่มีวันที่ในแต่ละแถว → ใช้วันที่จากชื่อไฟล์ (แก้ได้ก่อนบันทึก)
   - COD = 0 คือลูกค้าโอนมาก่อนแล้ว ไฟล์ไม่บอกยอดโอน ยกเว้นร้านจดไว้ท้ายชื่อผู้รับ เช่น "(1ช#330)" = โอนแล้ว 330
   - ชื่อ เบอร์โทร ที่อยู่ลูกค้า ไม่ถูกเก็บ เก็บเฉพาะรหัสสินค้าที่จดไว้ท้ายชื่อ */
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
  P.looksLike = (wb) => !!findTable(wb, COLS, NEED);

  /* รหัสสินค้าที่ร้านจดไว้ท้ายชื่อผู้รับ: "ชื่อ (1ชทว*)" หรือ "ชื่อ 1ถป" — คืนเฉพาะส่วนรหัส ไม่คืนชื่อ */
  P.codeOf = (consignee) => {
    const s = String(consignee || '').replace(/\d{7,}/g, ' ').trim(); // กันเบอร์โทรที่ติดมากับชื่อ
    const m = s.match(/\(([^()]*)\)?\s*$/) || s.match(/([@#]?\d.*)$/);
    return m ? m[1].replace(/\s+/g, ' ').trim().slice(0, 60) : '';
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
    if (!t) throw new Error('ไม่ใช่ไฟล์ของเพจ (ต้องมีคอลัมน์ Tracking No., COD Amount และ Total Charge)');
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
        fileTransfer: cod > 0 ? null : P.noteAmount(code),
        codFee: num(r, 'codFee'), codVat: num(r, 'codVat'), freight: num(r, 'freight'), area: num(r, 'area'), ins: num(r, 'ins'), charge: num(r, 'charge'),
        weight: m.weight == null ? null : U.parseNumber(r[m.weight]), itemType: txt(r, 'itemType'),
      };
      by.set(tracking, rec);
    });
    const recs = [...by.values()];
    const { date, stamp } = P.stampOf(file.name);
    const lines = recs.map((r) => JSON.stringify(r)).sort();
    const fp = (await I.fingerprint({ headers: [], headerIdx: -1, rows: lines })) || U.hash(lines.join('\n'));
    return { recs, skipped, repeated, date, stamp, fp, fileId: 'pf_' + fp, name: P.cleanName(file.name), check: P.check(wb, recs) };
  };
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

  /* ---------- คำนวณ ---------- */
  P.KIND = { cod: ['COD', 'b-blue'], paid: ['โอนแล้ว', 'b-green'], unknown: ['ยังไม่ระบุยอดโอน', 'b-butter'], void: ['ตีกลับ / ยกเลิก', 'b-red'] };
  P.kind = (r) => (r.void ? 'void' : r.cod > 0 ? 'cod' : r.transfer != null ? 'paid' : 'unknown');
  P.sale = (r) => (r.void ? 0 : U.round2((r.cod || 0) + (r.transfer || 0)));
  P.net = (r) => U.round2(P.sale(r) - (r.charge || 0)); // ตีกลับก็ยังเสียค่าส่ง
  P.courier = (r) => (/^TH\d/.test(r.tracking) ? 'Flash' : /^KEX|^KER/.test(r.tracking) ? 'KEX' : (r.tracking.match(/^[A-Z]+/) || [''])[0]);
  P.all = () => A.db.all('pageSales').sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.stamp || '').localeCompare(a.stamp || '') || a.tracking.localeCompare(b.tracking));
  P.totals = (rows) => {
    const t = { count: rows.length, sales: 0, cod: 0, transfer: 0, charge: 0, freight: 0, codFee: 0, net: 0, unknown: 0, voided: 0 };
    rows.forEach((r) => {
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
