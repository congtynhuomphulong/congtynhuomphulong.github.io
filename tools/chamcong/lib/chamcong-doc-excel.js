// T2 — Đọc file chấm công (.xls giả dạng HTML và .xlsx) → mảng LanQuetThe.
// Không dùng DOM (chạy được trên Node để kiểm thử); nhánh .xlsx cần biến toàn cục ExcelJS.
// Hợp đồng: dist/spec-convert-excel-chamcong.md mục 4.3, 4.4, 5.2.
(() => {
  'use strict';

  const COT_ID = 'ID Người';
  const COT_TEN = 'Tên';
  const COT_THOI_GIAN = 'Thời gian';
  const MAU_THOI_GIAN = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

  function taoLoi(code, message, cause) {
    const e = new Error(message);
    e.code = code;
    if (cause) e.cause = cause;
    return e;
  }

  // ---------- Gợi ý định dạng theo đuôi tên file (chỉ dùng cho UI) ----------
  function doanDinhDang(tenFile) {
    const ten = String(tenFile || '').trim().toLowerCase();
    if (ten.endsWith('.xlsx')) return 'xlsx';
    if (ten.endsWith('.xls')) return 'html_gia_xls';
    return 'khong_xac_dinh';
  }

  // ---------- Giải mã HTML entity (thay cho DOMParser) ----------
  const ENTITY_TEN = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

  function giaiMaEntity(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (nguyen, ma) => {
      if (ma[0] === '#') {
        const so = ma[1] === 'x' || ma[1] === 'X' ? parseInt(ma.slice(2), 16) : parseInt(ma.slice(1), 10);
        return so > 0 && so <= 0x10FFFF ? String.fromCodePoint(so) : nguyen;
      }
      const kyTu = ENTITY_TEN[ma.toLowerCase()];
      return kyTu === undefined ? nguyen : kyTu;
    });
  }

  // Nội dung hiển thị của một ô: bỏ thẻ con, gộp khoảng trắng như trình duyệt, giải mã entity.
  function vanBanO(html) {
    const s = html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
    return giaiMaEntity(s).trim().normalize('NFC');
  }

  // ---------- Dựng LanQuetThe từ bảng chữ (dùng chung cho HTML và .xlsx) ----------
  // hang: [{ dong: số dòng để báo cảnh báo, o: string[] các ô }]
  function timCotTieuDe(hang) {
    for (let i = 0; i < hang.length; i++) {
      const o = hang[i].o;
      const id = o.indexOf(COT_ID);
      const thoiGian = o.indexOf(COT_THOI_GIAN);
      if (id >= 0 && thoiGian >= 0) return { viTri: i, id, ten: o.indexOf(COT_TEN), thoiGian };
    }
    return null;
  }

  function soSanhIdNguoi(a, b) {
    const na = Number(a), nb = Number(b);
    if (a !== '' && b !== '' && Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  function dungLanQuet(hang) {
    const cot = timCotTieuDe(hang);
    if (!cot) {
      throw taoLoi('KHONG_TIM_THAY_BANG',
        'Không tìm thấy dòng tiêu đề cột ("ID Người" và "Thời gian") trong file — có thể không phải báo cáo chấm công.');
    }
    const soOToiThieu = Math.max(cot.id, cot.ten, cot.thoiGian) + 1;
    const ketQua = [];
    const canhBao = [];
    for (const { dong, o } of hang.slice(cot.viTri + 1)) {
      if (o.every(x => x === '' || x === '-')) continue;
      if (o.length < soOToiThieu) { canhBao.push({ dong, lyDo: 'thieu_cot', tho: o }); continue; }
      const idNguoi = o[cot.id].replace(/^'/, '').trim();
      if (!idNguoi) { canhBao.push({ dong, lyDo: 'thieu_id_nguoi', tho: o }); continue; }
      const thoiGian = o[cot.thoiGian];
      if (!MAU_THOI_GIAN.test(thoiGian)) { canhBao.push({ dong, lyDo: 'thoi_gian_khong_hop_le', tho: o }); continue; }
      ketQua.push({
        idNguoi,
        ten: cot.ten >= 0 ? o[cot.ten] : '',
        thoiGian,
        ngay: thoiGian.slice(0, 10),
        gio: thoiGian.slice(11, 19)
      });
    }
    ketQua.sort((a, b) => soSanhIdNguoi(a.idNguoi, b.idNguoi) || (a.thoiGian < b.thoiGian ? -1 : a.thoiGian > b.thoiGian ? 1 : 0));
    ketQua.canhBao = canhBao;
    return ketQua;
  }

  // ---------- .xls giả (HTML) ----------
  // File thật không mở <tr> cho từng dòng dữ liệu, nên tách theo </tr> thay vì ghép cặp thẻ.
  // Số dòng cảnh báo = thứ tự hàng có <td> trong file, đếm từ 1 (hàng tiêu đề báo cáo là 1).
  async function docHtmlGiaXls(noiDungChuoi) {
    const hang = [];
    for (const doan of String(noiDungChuoi).split(/<\/tr>/i)) {
      const o = [];
      const mau = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
      let m;
      while ((m = mau.exec(doan)) !== null) o.push(vanBanO(m[1]));
      if (o.length) hang.push({ dong: hang.length + 1, o });
    }
    return dungLanQuet(hang);
  }

  // ---------- .xlsx (ExcelJS) ----------
  const pad2 = n => String(n).padStart(2, '0');

  // ExcelJS đổi số ngày của Excel thành Date theo mốc UTC, nên giờ hiển thị trong ô
  // nằm ở các getter UTC (getHours() sẽ lệch theo múi giờ máy, ví dụ +7 ở Việt Nam).
  function dinhDangNgayGio(d) {
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} `
      + `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
  }

  function vanBanOXlsx(cell) {
    if (cell.value instanceof Date) return dinhDangNgayGio(cell.value);
    return String(cell.text == null ? '' : cell.text).replace(/\s+/g, ' ').trim().normalize('NFC');
  }

  // Số dòng cảnh báo = số dòng Excel thật.
  async function docXlsx(arrayBuffer) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(arrayBuffer);
    const ws = wb.worksheets[0];
    const hang = [];
    if (ws) {
      for (let r = 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const o = [];
        for (let c = 1; c <= ws.columnCount; c++) o.push(vanBanOXlsx(row.getCell(c)));
        while (o.length && o[o.length - 1] === '') o.pop();
        if (o.length) hang.push({ dong: r, o });
      }
    }
    return dungLanQuet(hang);
  }

  // ---------- Nhận diện theo byte đầu và đọc ----------
  function batDauBang(bytes, chuKy) {
    return bytes.length >= chuKy.length && chuKy.every((b, i) => bytes[i] === b);
  }

  // file: File/Blob (có arrayBuffer()) hoặc ArrayBuffer.
  async function docFile(file) {
    const buf = file instanceof ArrayBuffer ? file : await file.arrayBuffer();
    const bytes = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));

    if (batDauBang(bytes, [0x50, 0x4B, 0x03, 0x04])) {
      try {
        return await docXlsx(buf);
      } catch (e) {
        if (e.code === 'KHONG_TIM_THAY_BANG') throw e;
        throw taoLoi('DINH_DANG_KHONG_HO_TRO', 'File .xlsx bị hỏng hoặc không đọc được.', e);
      }
    }
    if (batDauBang(bytes, [0xD0, 0xCF, 0x11, 0xE0])) {
      throw taoLoi('DINH_DANG_KHONG_HO_TRO',
        'File .xls nhị phân (Excel 97-2003) chưa được hỗ trợ. Hãy mở bằng Excel rồi lưu lại dạng .xlsx.');
    }
    const chuoi = new TextDecoder('utf-8').decode(buf); // TextDecoder mặc định đã bỏ BOM UTF-8
    if (chuoi.trim()[0] === '<') return docHtmlGiaXls(chuoi);
    throw taoLoi('DINH_DANG_KHONG_HO_TRO', 'Không nhận ra định dạng file. Chỉ hỗ trợ file .xls xuất từ máy chấm công hoặc .xlsx.');
  }

  const docExcel = { doanDinhDang, docHtmlGiaXls, docXlsx, docFile };

  if (typeof window !== 'undefined') {
    window.ChamCongImport = window.ChamCongImport || {};
    window.ChamCongImport.docExcel = docExcel;
  }
  if (typeof module !== 'undefined') module.exports = docExcel;
})();
