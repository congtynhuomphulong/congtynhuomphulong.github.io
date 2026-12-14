// Lớp I/O (T4): ghi KeHoachGhi xuống data/<năm>/t<tháng>/nvN.json và cập nhật data/months.txt
// qua File System Access API. Lõi thuần (_tinhNoiDungMonthsTxtMoi, _mergeOrgTemplate, _dinhDangJson)
// không đụng API trình duyệt để chạy thử được bằng Node.
(function () {
  'use strict';

  const MA_LOI_GHI = 'KHONG_CO_QUYEN_GHI';
  const TEN_MONTHS = 'months.txt';
  // File mới dùng LF như data/org và các tháng 2027; file cũ thì giữ EOL của chính nó để git diff gọn.
  const EOL_JSON_MAC_DINH = '\n';
  // months.txt hiện dùng CRLF (Quyết định G).
  const EOL_MONTHS_MAC_DINH = '\r\n';
  // Thứ tự chu kỳ 26→25 như mọi file nvN.json hiện có. Phải tự sắp vì JS luôn đưa khóa dạng số nguyên
  // ("10".."31") lên trước "01".."09", nên JSON.parse/stringify làm hỏng thứ tự này.
  const THU_TU_NGAY = [26, 27, 28, 29, 30, 31]
    .concat(Array.from({ length: 25 }, (_, i) => i + 1))
    .map(n => String(n).padStart(2, '0'));
  const VI_TRI_NGAY = new Map(THU_TU_NGAY.map((d, i) => [d, i]));

  function _taoLoi(message, cause) {
    const e = new Error(message);
    e.code = MA_LOI_GHI;
    if (cause) e.cause = cause;
    return e;
  }

  // Hợp đồng chỉ có một mã cho mọi lỗi ghi (4.6), nên lỗi thô nào cũng được bọc về KHONG_CO_QUYEN_GHI.
  function _boc(e, moTa) {
    if (e && e.code === MA_LOI_GHI) return e;
    return _taoLoi(`${moTa}: ${(e && (e.message || e.name)) || 'lỗi không rõ'}`, e);
  }

  function _laKhongTimThay(e) { return !!e && e.name === 'NotFoundError'; }

  function _boBom(s) { return s.charCodeAt(0) === 0xFEFF ? s.slice(1) : s; }

  function _phatHienEol(s, macDinh) {
    if (s.includes('\r\n')) return '\r\n';
    return s.includes('\n') ? '\n' : macDinh;
  }

  // ---------- Lõi thuần ----------

  /** Trả nội dung months.txt mới; không có tháng nào cần thêm thì trả nguyên văn nội dung cũ. */
  function _tinhNoiDungMonthsTxtMoi(noiDungCu, cacThangMoi) {
    const cu = noiDungCu || '';
    const eol = _phatHienEol(cu, EOL_MONTHS_MAC_DINH);
    const dong = cu === '' ? [] : cu.split(/\r?\n/);
    while (dong.length && dong[dong.length - 1].trim() === '') dong.pop();
    const daCo = new Set(dong.map(d => d.trim()));
    const them = [];
    for (const t of cacThangMoi || []) {
      const thang = String(t).trim();
      if (thang && !daCo.has(thang)) { daCo.add(thang); them.push(thang); }
    }
    if (!them.length) return cu;
    // Không thêm newline cuối file: khớp quy ước hiện tại của data/months.txt.
    return dong.concat(them).join(eol);
  }

  /** Merge OrgTemplate mới (từ Excel) vào nội dung file cũ theo 4.5/5.4. */
  function _mergeOrgTemplate(cu, moi) {
    cu = cu && typeof cu === 'object' ? cu : {};
    const dataCu = cu.data && typeof cu.data === 'object' ? cu.data : {};
    const data = {};
    for (const [ngay, o] of Object.entries((moi && moi.data) || {})) {
      const c = dataCu[ngay];
      // Ô rỗng ở dữ liệu mới nghĩa là Excel không có lần quẹt ngày đó (Q2) — giữ nguyên ngày cũ.
      if (!(o && (o.in || o.out)) && c) { data[ngay] = c; continue; }
      data[ngay] = {
        in: (o && o.in) || '',
        out: (o && o.out) || '',
        ot: (c && c.ot) || (o && o.ot) || ''   // ot là mã nghỉ nhập tay, không được mất
      };
    }
    for (const ngay of Object.keys(dataCu)) if (!(ngay in data)) data[ngay] = dataCu[ngay];
    const kq = { name: cu.name || moi.name || '', soHDLD: cu.soHDLD || moi.soHDLD || '', data };
    for (const k of Object.keys(cu)) if (!(k in kq)) kq[k] = cu[k];
    return kq;
  }

  /** Chuỗi JSON theo đúng bố cục file tháng hiện có: mỗi ngày một dòng, khóa ngày theo chu kỳ. */
  function _dinhDangJson(obj, eol) {
    eol = eol || EOL_JSON_MAC_DINH;
    const viTri = d => (VI_TRI_NGAY.has(d) ? VI_TRI_NGAY.get(d) : THU_TU_NGAY.length);
    const dong = ['{'];
    const khoa = Object.keys(obj);
    khoa.forEach((k, i) => {
      const phay = i < khoa.length - 1 ? ',' : '';
      const v = obj[k];
      if (k === 'data' && v && typeof v === 'object') {
        const ngay = Object.keys(v).sort((a, b) => viTri(a) - viTri(b));
        dong.push('  "data": {');
        ngay.forEach((d, j) => dong.push(
          `    ${JSON.stringify(d)}: ${JSON.stringify(v[d])}${j < ngay.length - 1 ? ',' : ''}`));
        dong.push('  }' + phay);
      } else {
        dong.push(`  ${JSON.stringify(k)}: ${JSON.stringify(v)}${phay}`);
      }
    });
    dong.push('}');
    return dong.join(eol) + eol;
  }

  // ---------- Phần đụng File System Access API ----------

  // Handle lấy lại từ IndexedDB có thể đã mất quyền, nên mọi hàm công khai đều kiểm lại trước khi dùng.
  // Xin luôn quyền readwrite (cả ở doFileDaTonTai) để hộp thoại quyền hiện ngay bước đầu, khi cử chỉ
  // bấm nút của người dùng còn hiệu lực — sau confirm() thì requestPermission có thể bị chặn.
  async function _damBaoQuyen(dirHandle) {
    if (!dirHandle || typeof dirHandle.getDirectoryHandle !== 'function') {
      throw _taoLoi('Trình duyệt không hỗ trợ ghi thư mục (File System Access API) hoặc chưa chọn thư mục data/ — hãy dùng Chrome hoặc Edge.');
    }
    if (typeof dirHandle.queryPermission !== 'function') return;
    const mode = { mode: 'readwrite' };
    try {
      if (await dirHandle.queryPermission(mode) === 'granted') return;
      if (typeof dirHandle.requestPermission === 'function'
        && await dirHandle.requestPermission(mode) === 'granted') return;
    } catch (e) {
      throw _boc(e, 'Không xin được quyền ghi vào thư mục đã chọn');
    }
    throw _taoLoi('Chưa được cấp quyền ghi vào thư mục đã chọn.');
  }

  async function _moThuMuc(dirHandle, thuMuc, create) {
    let h = dirHandle;
    for (const ten of String(thuMuc || '').split('/').filter(Boolean)) {
      h = await h.getDirectoryHandle(ten, { create });
    }
    return h;
  }

  async function _layTepNeuCo(thuMuc, tenTep) {
    try {
      return await thuMuc.getFileHandle(tenTep, { create: false });
    } catch (e) {
      if (_laKhongTimThay(e)) return null;
      throw e;
    }
  }

  async function _docChuoi(fileHandle) {
    const f = await fileHandle.getFile();
    return f.text();
  }

  // Ghi chuỗi thuần (không BOM, Quyết định G); lỗi giữa chừng thì abort để không để lại file dở.
  async function _ghiChuoi(fileHandle, noiDung) {
    const w = await fileHandle.createWritable();
    try {
      await w.write(noiDung);
      await w.close();
    } catch (e) {
      try { if (w.abort) await w.abort(); } catch (_) { /* lỗi gốc quan trọng hơn */ }
      throw e;
    }
  }

  /** Dò các tenTep đã tồn tại trong thư mục tháng đích; không ghi và không tạo thư mục. */
  async function doFileDaTonTai(dirHandle, keHoach) {
    await _damBaoQuyen(dirHandle);
    let thuMuc;
    try {
      thuMuc = await _moThuMuc(dirHandle, keHoach.thuMuc, false);
    } catch (e) {
      if (_laKhongTimThay(e)) return [];
      throw _boc(e, `Không mở được thư mục ${keHoach.thuMuc}`);
    }
    const daCo = [];
    for (const tep of keHoach.tepSeGhi || []) {
      try {
        if (await _layTepNeuCo(thuMuc, tep.tenTep)) daCo.push(tep.tenTep);
      } catch (e) {
        throw _boc(e, `Không kiểm tra được ${keHoach.thuMuc}/${tep.tenTep}`);
      }
    }
    return daCo;
  }

  /** Ghi một tháng. Không reject: mọi lỗi nằm trong KetQuaGhi.loi để lớp điều phối quyết định dừng hay tiếp. */
  async function ghiKeHoach(dirHandle, keHoach, tuyChon) {
    const ghiDe = !(tuyChon && tuyChon.ghiDe === false);   // mặc định true = cho phép merge (4.5)
    const kq = { thang: keHoach.thang, soTepDaGhi: 0, soTepBoQua: 0, loi: [] };
    let thuMuc;
    try {
      await _damBaoQuyen(dirHandle);
      thuMuc = await _moThuMuc(dirHandle, keHoach.thuMuc, true);
    } catch (e) {
      kq.loi.push({ tenTep: `(thư mục ${keHoach.thang})`,
        error: _boc(e, `Không mở/tạo được thư mục ${keHoach.thuMuc}`) });
      return kq;
    }
    for (const tep of keHoach.tepSeGhi || []) {
      try {
        let fh = await _layTepNeuCo(thuMuc, tep.tenTep);
        if (fh && !ghiDe) { kq.soTepBoQua++; continue; }
        let noiDung = tep.noiDung;
        let eol = EOL_JSON_MAC_DINH;
        if (fh) {
          const chuoi = await _docChuoi(fh);
          eol = _phatHienEol(chuoi, eol);
          let cu;
          try {
            cu = JSON.parse(_boBom(chuoi));
          } catch (e) {
            throw _taoLoi(`File ${keHoach.thuMuc}/${tep.tenTep} hiện có không phải JSON hợp lệ — không ghi đè để tránh mất dữ liệu nhập tay.`, e);
          }
          noiDung = _mergeOrgTemplate(cu, tep.noiDung);
        } else {
          fh = await thuMuc.getFileHandle(tep.tenTep, { create: true });
        }
        await _ghiChuoi(fh, _dinhDangJson(noiDung, eol));
        kq.soTepDaGhi++;
      } catch (e) {
        kq.loi.push({ tenTep: tep.tenTep, error: _boc(e, `Không ghi được ${keHoach.thuMuc}/${tep.tenTep}`) });
      }
    }
    return kq;
  }

  /** Nối các tháng còn thiếu vào cuối months.txt (tạo file nếu chưa có). */
  async function capNhatMonthsTxt(dirHandle, cacThangMoi) {
    await _damBaoQuyen(dirHandle);
    try {
      let fh = await _layTepNeuCo(dirHandle, TEN_MONTHS);
      const cu = fh ? await _docChuoi(fh) : '';
      const moi = _tinhNoiDungMonthsTxtMoi(cu, cacThangMoi);
      if (moi === cu) return;   // không đổi thì không ghi, tránh chạm file vô ích
      if (!fh) fh = await dirHandle.getFileHandle(TEN_MONTHS, { create: true });
      await _ghiChuoi(fh, moi);
    } catch (e) {
      throw _boc(e, `Không cập nhật được ${TEN_MONTHS}`);
    }
  }

  const ghiFile = {
    ghiKeHoach, doFileDaTonTai, capNhatMonthsTxt,
    _tinhNoiDungMonthsTxtMoi, _mergeOrgTemplate, _dinhDangJson
  };
  if (typeof window !== 'undefined') {
    window.ChamCongImport = window.ChamCongImport || {};
    window.ChamCongImport.ghiFile = ghiFile;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = ghiFile;
})();
