// Điều phối "Nộp file excel chấm công" trên ktCongCu.html (T1).
// File này chỉ gắn sự kiện và gọi các module lib/chamcong-*.js qua window.ChamCongImport; mọi
// logic nghiệp vụ nằm ở các lớp lõi để chạy thử được bằng Node, không phụ thuộc DOM.
(() => {
  'use strict';
  const NS = window.ChamCongImport = window.ChamCongImport || {};

  const ORG_URL = '../../data/org/nv';
  const LS_BAN_DO = 'ccImportBanDoNhanVien';
  const IDB_TEN = 'chamcong-import', IDB_KHOA_THU_MUC = 'thuMucData';
  const CANH_BAO_SUY_DOAN = 'Dữ liệu vào/ra được suy đoán tự động từ log quẹt thẻ, có thể sai lệch — vui lòng rà lại trước khi ghi.';
  // Token GitHub lưu thô trong localStorage theo yêu cầu người dùng (dist/spec-commit-github.md):
  // tiện hơn là an toàn, nên chỉ dùng trên máy kế toán tin cậy.
  const LS_TOKEN = 'chamcong.ghToken';
  const MODULE_FILE = {
    github: 'lib/chamcong-github.js',
    docExcel: 'lib/chamcong-doc-excel.js',
    dungJson: 'lib/chamcong-dung-json.js',
    ghiFile: 'lib/chamcong-ghi-file.js'
  };
  // Nhãn tiếng Việt theo bảng mã lỗi 4.6 của spec; error.message của module được nối phía sau.
  const NHAN_LOI = {
    DINH_DANG_KHONG_HO_TRO: 'Định dạng file không được hỗ trợ',
    KHONG_TIM_THAY_BANG: 'Không tìm thấy bảng chấm công (thiếu cột "ID Người" / "Thời gian")',
    THIEU_ANH_XA_NHAN_VIEN: 'Còn nhân viên chưa có "ID Nhân Viên"',
    KHONG_CO_QUYEN_GHI: 'Không ghi được vào thư mục',
    TEP_DA_TON_TAI: 'File đã tồn tại',
    GITHUB_HTTP: 'Lỗi GitHub',
    GITHUB_TOKEN_RONG: 'Chưa có token GitHub'
  };

  const $ = id => document.getElementById(id);
  const el = {
    btn: $('ccImportBtn'), file: $('ccImportFile'), status: $('ccImportStatus'),
    tableWrap: $('ccImportTableWrap'), summary: $('ccImportSummary'),
    writeWrap: $('ccImportWriteWrap'), writeBtn: $('ccImportWriteBtn'),
    doiThuMucBtn: $('ccImportDoiThuMuc'), noFsa: $('ccImportNoFsa')
  };
  // Khối "Kết nối GitHub" tách riêng để trang cũ chưa có khối này vẫn chạy phần đọc/ghi như trước.
  const elGh = {
    token: $('ccGhToken'), luu: $('ccGhLuu'), xoa: $('ccGhXoa'),
    trangThai: $('ccGhTrangThai'), day: $('ccImportPushBtn')
  };
  const coGh = !!(elGh.token && elGh.luu && elGh.xoa && elGh.trangThai && elGh.day);
  if (!el.btn || !el.file) return;

  const coFsa = typeof window.showDirectoryPicker === 'function';
  const S = {
    // daGhi = { dir, tep: [{thuMuc, tenTep}], thang: [...] } của lần ghi thành công gần nhất;
    // nút đẩy chỉ đẩy đúng các file này để commit không kéo theo thay đổi khác trong thư mục.
    dangDay: false, daGhi: null,
    dangDoc: false, dangGhi: false,
    lanQuet: null, templateOrg: null, idOrgGoc: new Set(), tuDanhSo: new Set(),
    banDo: [], keHoach: []
  };

  const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const maLoi = (code, message) => Object.assign(new Error(message), { code });

  // Các module T2–T4 có thể chưa được viết / nạp lỗi 404; báo rõ tên file thay vì TypeError thô.
  function layHam(mod, ten) {
    const khoi = NS[mod];
    if (!khoi || typeof khoi[ten] !== 'function') {
      throw new Error(`Chưa nạp được module ${mod} (${MODULE_FILE[mod]}) — thiếu hàm ${mod}.${ten}.`);
    }
    return khoi[ten].bind(khoi);
  }

  function moTaLoi(e) {
    const msg = (e && e.message) || String(e);
    const nhan = e && NHAN_LOI[e.code];
    return nhan && nhan !== msg ? `${nhan}: ${msg}` : msg;
  }

  function baoTrangThai(text, loai) {
    el.status.textContent = text;
    el.status.className = 'status' + (loai ? ' ' + loai : '');
  }

  function anKetQua() {
    el.tableWrap.hidden = el.summary.hidden = el.writeWrap.hidden = true;
    S.keHoach = [];
    anNutDay();
  }

  // ---------------- template data/org ----------------
  // Không liệt kê được thư mục qua fetch nên dò nv1, nv2…; chỉ dừng sau 3 số liên tiếp không có
  // để vẫn đọc đủ khi một nvN cũ bị xóa (số không tái sử dụng — Quyết định L).
  let huaTemplate = null;
  function docTemplateOrg() {
    if (!huaTemplate) {
      huaTemplate = (async () => {
        const kq = {};
        for (let n = 1, truot = 0; truot < 3; n++) {
          try {
            const r = await fetch(ORG_URL + n + '.json', { cache: 'no-store' });
            if (!r.ok) { truot++; continue; }
            kq[String(n)] = JSON.parse((await r.text()).replace(/^\uFEFF/, ''));
            truot = 0;
          } catch (e) { truot++; }
        }
        // Không đọc được gì (mạng chập chờn, mở bằng file://) thì lần sau thử lại, không nhớ kết quả rỗng.
        if (!Object.keys(kq).length) huaTemplate = null;
        return kq;
      })();
    }
    return huaTemplate;
  }

  // ---------------- bản đồ nhân viên đã lưu ----------------
  function docBanDoCu() {
    try {
      const v = JSON.parse(localStorage.getItem(LS_BAN_DO) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }

  // Gộp theo idNguoi để không xóa ánh xạ của nhân viên không có mặt trong file lần này. Bỏ dòng
  // rỗng vì một mục rỗng được ưu tiên ở banDoCu sẽ che mất gợi ý so khớp tên của T3 lần sau.
  function luuBanDo(banDo) {
    try {
      const gop = new Map(docBanDoCu().map(x => [x.idNguoi, x]));
      for (const x of banDo) if (x.idNhanVien) gop.set(x.idNguoi, { idNguoi: x.idNguoi, idNhanVien: x.idNhanVien, name: x.name });
      localStorage.setItem(LS_BAN_DO, JSON.stringify([...gop.values()]));
    } catch (e) { /* lỗi localStorage bỏ qua lặng lẽ (spec 5.1) */ }
  }

  // ---------------- bảng + tóm tắt ----------------
  function nhanDong(x) {
    if (!x.idNhanVien) return '<span class="cc-chua" title="Chưa ánh xạ — hãy nhập số N của nvN.json">⚠</span>';
    if (S.tuDanhSo.has(x.idNguoi)) return '<span class="cc-moi" title="Nhân viên chưa có trong data/org, hệ thống đã cấp số — rà lại tên/số HĐLĐ">mới, tự đánh số</span>';
    return '';
  }

  // Sắp theo ID Nhân Viên tăng dần; dòng chưa có ID nằm cuối. Chỉ sắp khi hiển thị, không đổi S.banDo.
  function soSanhNhanVien(a, b) {
    const chuaCo = (x) => (x.idNhanVien ? 0 : 1);
    if (chuaCo(a) !== chuaCo(b)) return chuaCo(a) - chuaCo(b);
    return (Number(a.idNhanVien) - Number(b.idNhanVien)) ||
      String(a.idNguoi).localeCompare(String(b.idNguoi), 'en', { numeric: true });
  }

  function veBang() {
    const dong = [...S.banDo].sort(soSanhNhanVien).map(x => {
      const id = String(x.idNhanVien || '');
      return `<tr><td><input class="cc-id${id ? '' : ' warn'}" data-id-nguoi="${h(x.idNguoi)}" value="${h(id)}" inputmode="numeric" aria-label="ID Nhân Viên của ${h(x.name)}">` +
        `<span class="cc-tag">${nhanDong(x)}</span></td>` +
        `<td>${h(x.idNguoi)}</td>` +
        `<td>${h(x.name)}</td></tr>`;
    }).join('');
    el.tableWrap.innerHTML = '<table class="cc-table"><thead><tr><th>ID Nhân Viên</th><th>ID Người</th><th>Name</th></tr></thead>' +
      `<tbody>${dong}</tbody></table>`;
    el.tableWrap.hidden = false;
  }

  // apDungMauOrg ném đồng bộ (THIEU_ANH_XA_NHAN_VIEN…); lỗi hiện ở khối tóm tắt và giữ bảng lại
  // để người dùng sửa ánh xạ ngay, không phải chọn lại file.
  function dungKeHoach() {
    el.writeWrap.hidden = true;
    S.keHoach = [];
    let html;
    try {
      const kh = layHam('dungJson', 'apDungMauOrg')(S.banDo, S.templateOrg, S.lanQuet) || [];
      S.keHoach = kh;
      html = kh.length
        ? '<ul class="cc-thang">' + kh.map(k => `<li>Tháng <b>${h(k.thang)}</b> — ${(k.tepSeGhi || []).length} nhân viên.</li>`).join('') + '</ul>'
        : '<p>Không có tháng nào để ghi.</p>';
      el.writeWrap.hidden = !coFsa || !kh.length;
    } catch (e) {
      html = `<p class="status err">${h(moTaLoi(e))}</p>`;
    }
    el.summary.innerHTML = html + `<div class="cc-note">⚠ ${h(CANH_BAO_SUY_DOAN)}</div>`;
    el.summary.hidden = false;
  }

  // ---------------- đọc file ----------------
  async function xuLyFile(file) {
    S.dangDoc = true;
    el.btn.disabled = true;
    anKetQua();
    baoTrangThai(`Đang đọc file "${file.name}"…`);
    try {
      const lanQuet = await layHam('docExcel', 'docFile')(file);
      if (!lanQuet || !lanQuet.length) {
        baoTrangThai('Không tìm thấy lần quẹt thẻ nào trong file này.', 'err');
        return;
      }
      const goc = await docTemplateOrg();
      if (!Object.keys(goc).length) {
        throw new Error('Không đọc được data/org/nv*.json nên chưa ánh xạ được nhân viên. Hãy mở trang qua địa chỉ web (http/https), không mở trực tiếp file trên máy.');
      }
      S.lanQuet = lanQuet;
      // T3 được phép thêm template nvN mới vào templateOrg (Quyết định L); nhân bản để số đã cấp
      // ở lần đọc này không dính sang lần chọn file sau.
      S.templateOrg = JSON.parse(JSON.stringify(goc));
      S.idOrgGoc = new Set(Object.keys(goc));
      S.banDo = layHam('dungJson', 'taoBanDoNhanVien')(lanQuet, S.templateOrg, docBanDoCu()) || [];
      S.tuDanhSo = new Set(S.banDo.filter(x => x.idNhanVien && !S.idOrgGoc.has(String(x.idNhanVien))).map(x => x.idNguoi));
      veBang();
      const soNV = new Set(lanQuet.map(x => x.idNguoi)).size;
      const boQua = Array.isArray(lanQuet.canhBao) ? lanQuet.canhBao.length : 0;
      baoTrangThai(`Đọc xong: ${lanQuet.length} lần quẹt thẻ, ${soNV} nhân viên.` + (boQua ? ` Bỏ qua ${boQua} dòng không hợp lệ.` : ''), 'ok');
      dungKeHoach();
    } catch (e) {
      anKetQua();
      baoTrangThai(moTaLoi(e), 'err');
    } finally {
      S.dangDoc = false;
      el.btn.disabled = false;
      el.file.value = '';
    }
  }

  // Sửa tại chỗ thay vì vẽ lại bảng: sự kiện change bắn lúc rời ô, vẽ lại sẽ làm mất ô đang được
  // focus khi người dùng bấm Tab sang dòng kế tiếp.
  function suaAnhXa(e) {
    const o = e.target;
    const idNguoi = o && o.dataset && o.dataset.idNguoi;
    const muc = idNguoi && S.banDo.find(x => x.idNguoi === idNguoi);
    if (!muc) return;
    muc.idNhanVien = String(o.value || '').trim().replace(/^nv/i, '').replace(/\.json$/i, '');
    o.value = muc.idNhanVien;
    S.tuDanhSo.delete(idNguoi);
    o.classList.toggle('warn', !muc.idNhanVien);
    const tag = o.parentNode && o.parentNode.querySelector('.cc-tag');
    if (tag) tag.innerHTML = nhanDong(muc);
    // Số tự cấp chỉ lưu sau khi ghi thật, để chưa ghi thì lần sau T3 vẫn tự đánh số lại từ đầu.
    luuBanDo(S.banDo.filter(x => !S.tuDanhSo.has(x.idNguoi)));
    dungKeHoach();
  }

  // ---------------- chọn thư mục data/ ----------------
  // dirHandle không lưu được vào localStorage nên dùng IndexedDB; mọi lỗi IndexedDB coi như chưa nhớ.
  function idb(khoa, giaTri) {
    return new Promise(res => {
      try {
        const r = indexedDB.open(IDB_TEN, 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onerror = () => res(null);
        r.onsuccess = () => {
          try {
            const ghi = giaTri !== undefined;
            const kho = r.result.transaction('kv', ghi ? 'readwrite' : 'readonly').objectStore('kv');
            const t = ghi ? kho.put(giaTri, khoa) : kho.get(khoa);
            t.onsuccess = () => res(t.result);
            t.onerror = () => res(null);
          } catch (e) { res(null); }
        };
      } catch (e) { res(null); }
    });
  }

  async function layThuMuc(chonLai) {
    let dir = chonLai ? null : await idb(IDB_KHOA_THU_MUC);
    if (dir) {
      // Quyền của handle đã nhớ hết hạn sau mỗi phiên nên phải hỏi lại mỗi lần dùng.
      let q = 'denied';
      try {
        q = await dir.queryPermission({ mode: 'readwrite' });
        if (q !== 'granted') q = await dir.requestPermission({ mode: 'readwrite' });
      } catch (e) { q = 'denied'; }
      if (q !== 'granted') dir = null;
    }
    if (!dir) {
      dir = await window.showDirectoryPicker({ id: 'ccImport-data', mode: 'readwrite' });
      // T4 coi dirHandle là chính thư mục data/ (câu hỏi mở c); chọn nhầm gốc repo sẽ tạo
      // <gốc>/2026/t11 sai chỗ nên hỏi lại trước khi nhớ.
      if (dir.name !== 'data' && !confirm(`Thư mục đã chọn là "${dir.name}", không phải "data".\nVẫn ghi vào đây?`)) return null;
      await idb(IDB_KHOA_THU_MUC, dir);
    }
    return dir;
  }

  // ---------------- ghi ----------------
  async function ghi(chonLai) {
    if (S.dangGhi || !S.keHoach.length) return;
    // Đang đẩy thì không ghi đè file trên đĩa, nếu không nội dung commit có thể lẫn hai lần ghi.
    if (S.dangDay) return;
    S.dangGhi = true;
    anNutDay();
    el.writeBtn.disabled = true;
    if (el.doiThuMucBtn) el.doiThuMucBtn.disabled = true;
    try {
      // Kiểm module trước khi mở hộp thoại chọn thư mục, để không bắt người dùng chọn vô ích.
      const doFileDaTonTai = layHam('ghiFile', 'doFileDaTonTai');
      const ghiKeHoach = layHam('ghiFile', 'ghiKeHoach');
      const capNhatMonthsTxt = layHam('ghiFile', 'capNhatMonthsTxt');

      let dir;
      try {
        dir = await layThuMuc(chonLai);
      } catch (e) {
        if (e && e.name === 'AbortError') { baoTrangThai('Đã hủy chọn thư mục.'); return; }
        throw maLoi('KHONG_CO_QUYEN_GHI', (e && e.message) || String(e));
      }
      if (!dir) { baoTrangThai('Đã hủy ghi.'); return; }

      baoTrangThai(`Đang kiểm tra file đã có trong thư mục "${dir.name}"…`);
      const trung = [];
      for (const kh of S.keHoach) {
        const ds = await doFileDaTonTai(dir, kh);
        if (ds && ds.length) trung.push(`${kh.thang}: ${ds.join(', ')}`);
      }
      if (trung.length && !confirm(`Các file sau đã có dữ liệu:\n${trung.join('\n')}\n\n"in"/"out" sẽ bị ghi đè theo Excel, "ot" được giữ nguyên.\nTiếp tục ghi?`)) {
        baoTrangThai('Đã hủy ghi.');
        return;
      }

      // Tuần tự (Quyết định D): lỗi mở thư mục / quyền ở một tháng thì các tháng sau gần như chắc
      // cũng lỗi, nên dừng sớm thay vì bắn hàng loạt lỗi giống nhau.
      let soGhi = 0, soBoQua = 0;
      const dsLoi = [], thangDaGhi = [];
      const tepDaGhi = [];
      for (const kh of S.keHoach) {
        baoTrangThai(`Đang ghi tháng ${kh.thang}…`);
        let kq;
        try {
          kq = await ghiKeHoach(dir, kh, { ghiDe: true });
        } catch (e) {
          dsLoi.push(`${kh.thang}: ${moTaLoi(e)}`);
          break;
        }
        const loi = (kq && kq.loi) || [];
        soGhi += (kq && kq.soTepDaGhi) || 0;
        soBoQua += (kq && kq.soTepBoQua) || 0;
        dsLoi.push(...loi.map(x => `${kh.thang} / ${x.tenTep}: ${moTaLoi(x.error)}`));
        if (kq && kq.soTepDaGhi > 0) {
          thangDaGhi.push(kh.thang);
          // ghiKeHoach chỉ trả số đếm; với ghiDe:true không có tệp bỏ qua, nên tệp đã ghi = tệp dự
          // kiến trừ tệp nằm trong danh sách lỗi.
          const tenLoi = new Set(loi.map(x => x.tenTep));
          for (const tep of kh.tepSeGhi || []) {
            if (!tenLoi.has(tep.tenTep)) tepDaGhi.push({ thuMuc: kh.thuMuc, tenTep: tep.tenTep });
          }
        }
        if (loi.some(x => String(x.tenTep).startsWith('(thư mục'))) break;
      }

      let loiMonths = '';
      if (thangDaGhi.length) {
        try { await capNhatMonthsTxt(dir, thangDaGhi); } catch (e) { loiMonths = '\nKhông cập nhật được months.txt: ' + moTaLoi(e); }
      }
      if (soGhi > 0) {
        S.tuDanhSo.clear();
        luuBanDo(S.banDo);
        hienNutDay({ dir, tep: tepDaGhi, thang: thangDaGhi });
      }
      baoTrangThai(`Đã ghi ${soGhi} file, bỏ qua ${soBoQua}, lỗi ${dsLoi.length}.` +
        (dsLoi.length ? '\n' + dsLoi.join('\n') : '') + loiMonths, dsLoi.length || loiMonths ? 'err' : 'ok');
    } catch (e) {
      baoTrangThai(moTaLoi(e), 'err');
    } finally {
      S.dangGhi = false;
      el.writeBtn.disabled = false;
      if (el.doiThuMucBtn) el.doiThuMucBtn.disabled = false;
    }
  }

  // ---------------- kết nối + đẩy lên GitHub ----------------
  const KHONG_LUU_DUOC = 'Trình duyệt không lưu được token (localStorage bị chặn).';

  function baoGh(text, loai) {
    if (!coGh) return;
    elGh.trangThai.textContent = text;
    elGh.trangThai.className = 'status' + (loai ? ' ' + loai : '');
  }

  function anNutDay() {
    S.daGhi = null;
    if (coGh) elGh.day.hidden = true;
  }

  function hienNutDay(daGhi) {
    S.daGhi = daGhi;
    if (coGh) elGh.day.hidden = !daGhi.tep.length;
  }

  // Trả null khi localStorage không đọc được (chế độ ẩn danh chặn, file://…) để phân biệt với "chưa lưu".
  function docTokenLuu() {
    try { return localStorage.getItem(LS_TOKEN) || ''; } catch (e) { return null; }
  }

  function luuToken() {
    const t = elGh.token.value.trim();
    if (!t) { baoGh('Chưa nhập token GitHub.', 'err'); return; }
    try {
      localStorage.setItem(LS_TOKEN, t);
      elGh.token.value = t;
      baoGh('Đã lưu token trên máy này.', 'ok');
    } catch (e) { baoGh(KHONG_LUU_DUOC, 'err'); }
  }

  function xoaToken() {
    elGh.token.value = '';
    try {
      localStorage.removeItem(LS_TOKEN);
      baoGh('Đã xóa token khỏi máy này.', 'ok');
    } catch (e) { baoGh(KHONG_LUU_DUOC, 'err'); }
  }

  // Đọc lại từ đĩa thay vì dùng noiDung trong kế hoạch: file thật đã được merge với dữ liệu cũ
  // (giữ "ot") và định dạng lại, commit phải khớp đúng những gì đang nằm trong thư mục.
  async function docTep(dir, thuMuc, tenTep) {
    let h = dir;
    for (const ten of String(thuMuc || '').split('/').filter(Boolean)) h = await h.getDirectoryHandle(ten);
    return (await (await h.getFileHandle(tenTep)).getFile()).text();
  }

  // "2026/t12" → "T12/2026": khớp cách gọi tháng của kế toán trong thông điệp commit.
  const tenThang = t => { const [nam, thang] = String(t).split('/t'); return thang ? `T${thang}/${nam}` : `T${t}`; };

  async function dayLenGithub() {
    if (S.dangDay || S.dangGhi || !S.daGhi) return;
    const token = elGh.token.value.trim() || docTokenLuu() || '';
    if (!token) { baoGh('Chưa có token GitHub. Dán token vào ô rồi bấm Lưu.', 'err'); return; }
    const { dir, tep, thang } = S.daGhi;
    S.dangDay = true;
    elGh.day.disabled = el.writeBtn.disabled = true;
    try {
      const ghiLenGithub = layHam('github', 'ghiLenGithub');
      baoGh('Đang đọc các file vừa ghi…');
      const ds = [];
      for (const x of tep) {
        const tenDu = `${x.thuMuc}/${x.tenTep}`;
        try {
          ds.push({ path: `data/${tenDu}`, noiDung: await docTep(dir, x.thuMuc, x.tenTep) });
        } catch (e) { throw new Error(`Không đọc được data/${tenDu}: ${(e && e.message) || e}`); }
      }
      try {
        ds.push({ path: 'data/months.txt', noiDung: await docTep(dir, '', 'months.txt') });
      } catch (e) { throw new Error(`Không đọc được data/months.txt: ${(e && e.message) || e}`); }

      baoGh(`Đang đẩy ${ds.length} file lên GitHub…`);
      const kq = await ghiLenGithub(token, ds, 'Cập nhật chấm công ' + thang.map(tenThang).join(', '));
      // Ẩn nút sau khi đẩy xong để bấm lần nữa không tạo commit rỗng trùng nội dung.
      anNutDay();
      baoGh(`Đã đẩy ${kq.soFile} file lên GitHub, commit ${String(kq.sha).slice(0, 7)}.`, 'ok');
    } catch (e) {
      // moTaLoi chỉ dùng message, mà chamcong-github.js đã che token trong message.
      baoGh(moTaLoi(e), 'err');
    } finally {
      S.dangDay = false;
      elGh.day.disabled = el.writeBtn.disabled = false;
    }
  }

  // ---------------- gắn sự kiện ----------------
  // Đọc file không cần File System Access API nên cảnh báo hiện ngay khi tải trang, độc lập việc chọn file.
  if (el.noFsa) el.noFsa.hidden = coFsa;
  el.btn.addEventListener('click', () => { if (!S.dangDoc) el.file.click(); });
  el.file.addEventListener('change', () => {
    const f = el.file.files && el.file.files[0];
    if (f && !S.dangDoc) xuLyFile(f);
  });
  el.tableWrap.addEventListener('change', suaAnhXa);
  el.writeBtn.addEventListener('click', () => ghi(false));
  if (el.doiThuMucBtn) el.doiThuMucBtn.addEventListener('click', () => ghi(true));
  if (coGh) {
    const daLuu = docTokenLuu();
    if (daLuu === null) baoGh(KHONG_LUU_DUOC, 'err');
    else if (daLuu) { elGh.token.value = daLuu; baoGh('Đã lưu token trên máy này.', 'ok'); }
    elGh.luu.addEventListener('click', luuToken);
    elGh.xoa.addEventListener('click', xoaToken);
    elGh.day.addEventListener('click', dayLenGithub);
  }
})();
