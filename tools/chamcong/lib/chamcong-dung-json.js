// T3 — Bản đồ nhân viên + dựng JSON nvN theo template data/org (spec mục 4.3, 4.5, 5.3).
// Thuần JS, không DOM, không đọc/ghi file: nhận và trả dữ liệu để chạy thử được bằng Node.
(() => {
  'use strict';

  // Hai lần quẹt sát nhau hơn mức này coi là bấm lặp (Quyết định J).
  const NGUONG_TRUNG_MS = 5 * 60 * 1000;

  // Khóa ngày phải là chuỗi 2 chữ số và chèn theo thứ tự chu kỳ 26→25 như mọi file nvN.json thật;
  // JS tự sắp các khóa dạng số nguyên ("10".."31") lên trước "01".."09", nên thứ tự trong bộ nhớ
  // không phải chu kỳ 26→25; chamcong-ghi-file.js._dinhDangJson tự sắp lại khi ghi file.
  const KHOA_NGAY = [26, 27, 28, 29, 30, 31, ...Array.from({ length: 25 }, (_, i) => i + 1)]
    .map(n => String(n).padStart(2, '0'));

  function taoLoi(code, message) {
    const e = new Error(message);
    e.code = code;
    return e;
  }

  // Cùng cách chuẩn hóa với norm() của banluong-core.js; chép lại vì ktCongCu.html không nạp file đó.
  function tenKhongDau(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  // Chu kỳ chấm công 26→25 (Q1): ngày ≥ 26 thuộc tháng kế tiếp.
  function thangChamCong(ngayISO) {
    let nam = +ngayISO.slice(0, 4);
    let thang = +ngayISO.slice(5, 7);
    if (+ngayISO.slice(8, 10) >= 26 && ++thang > 12) { thang = 1; nam++; }
    return `${nam}/t${thang}`;
  }

  // Date.UTC để phép trừ không lệch vì múi giờ/giờ mùa hè của máy chạy.
  function msCua(q) {
    const t = q.thoiGian;
    return Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1, +t.slice(8, 10), +t.slice(11, 13), +t.slice(14, 16), +t.slice(17, 19));
  }

  const theoThoiGian = (a, b) => (a.thoiGian < b.thoiGian ? -1 : a.thoiGian > b.thoiGian ? 1 : 0);

  function khungNgay() {
    const data = {};
    for (const k of KHOA_NGAY) data[k] = { in: '', out: '', ot: '' };
    return data;
  }

  function gomTheoNhanVien(lanQuet) {
    const nhom = new Map();
    for (const q of lanQuet) {
      if (!nhom.has(q.idNguoi)) nhom.set(q.idNguoi, []);
      nhom.get(q.idNguoi).push(q);
    }
    for (const ds of nhom.values()) ds.sort(theoThoiGian);
    return nhom;
  }

  // Ghi thêm OrgTemplate mới vào templateOrg (Quyết định L) để apDungMauOrg dùng được ngay trong
  // cùng lần chạy; việc ghi data/org/nvN.json xuống đĩa là của T4.
  function taoBanDoNhanVien(lanQuet, templateOrg, banDoCu) {
    const daLuu = new Map();
    for (const x of banDoCu || []) if (x && x.idNhanVien) daLuu.set(String(x.idNguoi), String(x.idNhanVien));

    const theoTen = new Map();
    for (const [id, mau] of Object.entries(templateOrg)) {
      const k = tenKhongDau(mau && mau.name);
      theoTen.set(k, [...(theoTen.get(k) || []), id]);
    }

    // Tính cả số trong banDoCu để không cấp trùng số đã từng cấp mà data/org chưa có file.
    const soDaCo = [...Object.keys(templateOrg), ...daLuu.values()].map(Number).filter(n => Number.isInteger(n) && n > 0);
    let soLonNhat = Math.max(0, ...soDaCo);

    const banDo = [];
    for (const [idNguoi, ds] of gomTheoNhanVien(lanQuet)) {
      const name = ds[0].ten;
      let idNhanVien = daLuu.get(idNguoi);
      if (!idNhanVien) {
        const khop = theoTen.get(tenKhongDau(name)) || [];
        // Khớp mơ hồ (≥2) để trống cho người dùng tự chọn; chỉ khớp 0 mới là nhân viên mới.
        idNhanVien = khop.length === 1 ? khop[0] : khop.length ? '' : String(++soLonNhat);
      }
      if (idNhanVien && !templateOrg[idNhanVien]) templateOrg[idNhanVien] = { name, soHDLD: '', data: khungNgay() };
      banDo.push({ idNguoi, idNhanVien, name });
    }
    return banDo;
  }

  // Cách B (Quyết định J): khử lặp rồi ghép cặp tuần tự trên toàn bộ dòng thời gian của nhân viên,
  // không cắt theo ngày hay chu kỳ, để ca đêm vắt qua nửa đêm hoặc qua ngày 25→26 vẫn đúng cặp.
  function ghepCa(ds) {
    const conLai = [];
    let msTruoc = -Infinity;
    for (const q of ds) {
      const ms = msCua(q);
      if (ms - msTruoc < NGUONG_TRUNG_MS) continue;
      conLai.push(q);
      msTruoc = ms;
    }
    const ca = [];
    for (let i = 0; i < conLai.length; i += 2) ca.push({ vao: conLai[i], ra: conLai[i + 1] || null });
    return ca;
  }

  function apDungMauOrg(banDo, templateOrg, lanQuet) {
    const idCua = new Map(banDo.map(x => [String(x.idNguoi), String(x.idNhanVien || '')]));
    const nhom = gomTheoNhanVien(lanQuet);

    const chuaAnhXa = [];
    const khongCoMau = new Set();
    const quetTheoNv = new Map();
    for (const [idNguoi, ds] of nhom) {
      const idNhanVien = idCua.get(idNguoi) || '';
      if (!idNhanVien) { chuaAnhXa.push(`${idNguoi} (${ds[0].ten})`); continue; }
      if (!templateOrg[idNhanVien]) { khongCoMau.add(`nv${idNhanVien}`); continue; }
      // Một nvN có thể có nhiều idNguoi (đổi thẻ); gộp lại rồi ghép cặp chung.
      quetTheoNv.set(idNhanVien, [...(quetTheoNv.get(idNhanVien) || []), ...ds]);
    }
    if (chuaAnhXa.length || khongCoMau.size) {
      const phan = [];
      if (chuaAnhXa.length) phan.push(`Chưa có ID Nhân Viên cho ID Người: ${chuaAnhXa.join(', ')}.`);
      if (khongCoMau.size) phan.push(`Không có mẫu data/org cho: ${[...khongCoMau].join(', ')} — hãy chọn số nvN đang có.`);
      throw taoLoi('THIEU_ANH_XA_NHAN_VIEN', phan.join(' '));
    }

    const theoThang = new Map();
    for (const [idNhanVien, ds] of quetTheoNv) {
      ds.sort(theoThoiGian);
      for (const { vao, ra } of ghepCa(ds)) {
        const thang = thangChamCong(vao.ngay);
        if (!theoThang.has(thang)) theoThang.set(thang, new Map());
        const tepThang = theoThang.get(thang);
        if (!tepThang.has(idNhanVien)) {
          const mau = templateOrg[idNhanVien];
          tepThang.set(idNhanVien, { name: mau.name || '', soHDLD: mau.soHDLD || '', data: khungNgay() });
        }
        // Một ô ngày chỉ chứa một cặp: nếu nhiều ca cùng ngày vào thì lấy giờ vào sớm nhất và giờ
        // ra của ca cuối.
        const o = tepThang.get(idNhanVien).data[vao.ngay.slice(8, 10)];
        if (!o.in) o.in = vao.gio.slice(0, 5);
        if (ra) o.out = ra.gio.slice(0, 5);
      }
    }

    const soThang = t => { const [n, m] = t.split('/t'); return +n * 12 + +m; };
    return [...theoThang.keys()].sort((a, b) => soThang(a) - soThang(b)).map(thang => ({
      thang,
      thuMuc: thang,
      tepSeGhi: [...theoThang.get(thang)].sort((a, b) => a[0] - b[0]).map(([idNhanVien, noiDung]) => ({
        idNhanVien, tenTep: `nv${idNhanVien}.json`, noiDung
      }))
    }));
  }

  const dungJson = { gomTheoNhanVien, taoBanDoNhanVien, apDungMauOrg, thangChamCong };

  if (typeof window !== 'undefined') {
    window.ChamCongImport = window.ChamCongImport || {};
    window.ChamCongImport.dungJson = dungJson;
  }
  if (typeof module !== 'undefined') module.exports = dungJson;
})();
