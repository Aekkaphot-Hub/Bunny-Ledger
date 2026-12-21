/* ตัวหลักของโปรแกรม: sidebar, router (#/หน้า), เริ่มต้นระบบ */
(function (A) {
  const U = A.U;
  let current = null;
  let host = null; // กล่องของหน้าที่เปิดอยู่ — เปลี่ยนหน้าแล้วใช้กล่องใหม่ งานที่ค้างของหน้าเก่าจะวาดทับหน้าใหม่ไม่ได้

  function findItem(id) {
    for (const g of A.MENU) for (const it of g.items) if (it.id === id) return { g, it };
    return null;
  }

  A.renderSidebar = () => {
    const sb = document.getElementById('sidebar');
    const st = A.settings();
    const badges = A.calc.badges();
    const signedIn = !!(A.workspace && A.sync && A.sync.user());
    sb.innerHTML = `
      <div class="brand">
        <img src="assets/img/bunny-logo.svg" alt="Bunny Ledger">
        <div class="brand-text"><h2>Bunny Ledger</h2>${signedIn
          ? `<button class="shop-switch" id="shop-switch" title="เปลี่ยนร้าน / สร้างร้านใหม่"><span>${U.esc(st.shopName)}</span>${A.icon('swap')}</button>${A.workspace.isShared() ? `<small>${U.esc(A.workspace.roleLabel())}</small>` : ''}`
          : `<small>${U.esc(st.shopName)}</small>`}</div>
      </div>
      <button class="collapse-btn" id="collapse-btn" title="ย่อ/ขยายเมนู">${A.icon(document.getElementById('app').classList.contains('collapsed') ? 'chevR' : 'chevL')}</button>
      ${A.MENU.map((g) => ({ ...g, items: g.items.filter((it) => !A.workspace || A.workspace.canPage(it.id)) })).filter((g) => g.items.length).map((g) => `
        <div class="nav-group tone-${g.tone}">
          <div class="nav-group-title"><span>${g.title}</span></div>
          ${g.items.map((it) => {
            const n = it.badge ? badges[it.badge] : 0;
            return `<a class="nav-item tone-${g.tone} ${current === it.id ? 'active' : ''}" href="#/${it.id}" data-tip="${U.esc(it.label)} — ${U.esc(it.desc)}" title="${U.esc(it.desc)}">
              <span class="nav-ic">${A.icon(it.icon)}</span>
              <span class="nav-text"><b>${it.label}</b><small>${it.desc}</small></span>
              ${n ? `<span class="nav-badge" title="ต้องตามด่วน ${n} รายการ">${n > 99 ? '99+' : n}</span>` : ''}
            </a>`;
          }).join('')}
        </div>`).join('')}
    `;
    const sw = document.getElementById('shop-switch');
    if (sw) sw.onclick = () => A.workspace.openPicker();
    document.getElementById('collapse-btn').onclick = () => {
      const app = document.getElementById('app');
      app.classList.toggle('collapsed');
      U.lsSet('bunny.collapsed', app.classList.contains('collapsed'));
      A.renderSidebar();
    };
  };

  function route() {
    const hash = location.hash.replace(/^#\/?/, '') || 'dashboard';
    const [id, q] = hash.split('?');
    // พนักงานเปิดได้เฉพาะหน้าที่มีสิทธิ์ (ไม่เห็นรายจ่าย รายรับอื่น กำไร)
    const page = A.pages[id] && (!A.workspace || A.workspace.canPage(id)) ? id : 'dashboard';
    current = page;
    const meta = findItem(page);
    document.getElementById('page-title').textContent = meta ? meta.it.label.replace(/^\d\.\s*/, '') : (A.pages[page].title || '');
    document.getElementById('page-desc').textContent = (A.pages[page] && A.pages[page].desc) || (meta ? meta.it.desc : '');
    document.title = `${meta ? meta.it.label.replace(/^\d\.\s*/, '') : ''} · Bunny Ledger`;
    A.charts.reset();
    const view = document.getElementById('view');
    if (!host || host.dataset.page !== page) { host = document.createElement('div'); host.dataset.page = page; }
    host.innerHTML = '';
    view.replaceChildren(host);
    try {
      A.pages[page].render(host, new URLSearchParams(q || ''));
    } catch (e) {
      console.error(e);
      host.innerHTML = `<div class="notice red">${A.icon('alert')}<div>เกิดข้อผิดพลาดในหน้านี้: ${U.esc(e.message)}</div></div>`;
    }
    A.renderSidebar();
  }
  A.go = (path) => { if (location.hash === '#/' + path) route(); else location.hash = '#/' + path; };
  /* re-draw the current page, keeping scroll */
  A.rerender = () => {
    const y = window.scrollY;
    route();
    window.scrollTo(0, y);
  };
  const softRefresh = U.debounce(() => {
    const a = document.activeElement;
    const typing = a && /INPUT|TEXTAREA|SELECT/.test(a.tagName);
    if (typing || document.querySelector('.modal-back')) { A.renderSidebar(); return; }
    A.rerender();
  }, 400);

  function updateToday() {
    const t = U.today();
    document.getElementById('today-label').textContent = U.thDateLong(t);
  }

  async function boot() {
    if (U.lsGet('bunny.collapsed', false)) document.getElementById('app').classList.add('collapsed');
    updateToday();
    try {
      await A.db.init(A.workspace ? A.workspace.dbName() : undefined); // ฐานข้อมูลของร้านที่เปิดอยู่
    } catch (e) {
      document.getElementById('view').innerHTML = `<div class="notice red">${A.icon('alert')}<div>เปิดฐานข้อมูลในเครื่องไม่ได้: ${U.esc(e.message)}<br>ลองเปิดด้วย Chrome หรือ Edge ผ่านไฟล์ <b>เปิดโปรแกรม.bat</b></div></div>`;
      return;
    }
    A.db.on((e) => { if (e.remote) softRefresh(); else A.renderSidebar(); });
    window.addEventListener('hashchange', () => { closeDrawer(); A.ui.closeModals(); route(); window.scrollTo(0, 0); });
    setupChrome();
    route();
    setInterval(updateToday, 60000);
    if (A.pwa) A.pwa.boot();
    if (A.filestore) A.filestore.boot();
    if (A.authGate) A.authGate.boot();
    // ข้อมูลที่บันทึกด้วยรูปแบบที่ซิงก์ไม่ได้ → แปลงก่อนเริ่มซิงก์
    if (A.pageSales) { try { await A.pageSales.fixPays(); } catch (e) { console.error(e); } }
    if (A.sync) {
      let lastEmail = null; // เข้า/ออกจากระบบ → แสดง/ซ่อนปุ่มเปลี่ยนร้านบนเมนู
      A.sync.onStatus((s) => { if ((s.email || '') !== lastEmail) { lastEmail = s.email || ''; A.renderSidebar(); } });
      A.sync.boot();
    }
  }

  /* ปุ่มเมนูบนมือถือ (เมนูเลื่อนออกจากซ้าย) + ปุ่มติดตั้งแอป */
  function closeDrawer() { document.getElementById('app').classList.remove('menu-open'); }
  function setupChrome() {
    const app = document.getElementById('app');
    const mb = document.getElementById('menu-btn');
    mb.innerHTML = A.icon('menu');
    mb.onclick = () => app.classList.toggle('menu-open');
    document.getElementById('drawer-back').onclick = closeDrawer;
    document.getElementById('install-btn').innerHTML = `${A.icon('download')} <span class="install-label">ติดตั้งแอป</span>`;
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window.App);
