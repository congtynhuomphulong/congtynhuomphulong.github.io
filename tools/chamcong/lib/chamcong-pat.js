// T5 — Mã hóa/giải mã PAT trong trình duyệt bằng Web Crypto API (crypto.subtle).
// Định dạng PLPAT2, dùng chung với script Node scripts/ma-hoa-pat.js (file của bên này đọc được bên kia):
//   "PLPAT2" (6 byte ASCII) | salt 16 | iv 12 | bản mã || tag 16
//   Khóa: PBKDF2-HMAC-SHA256, 600000 vòng → AES-GCM 256 bit. AAD (additionalData) = magic.
//   Web Crypto trả bản mã đã nối tag ở cuối, nên phần sau iv được đưa thẳng vào decrypt.
// Passphrase do người dùng nhập mỗi lần dùng; module không lưu passphrase ở đâu cả.
// Không dùng DOM — chạy được trên Node ≥ 19 (globalThis.crypto.subtle) để kiểm thử.
// Hợp đồng: dist/spec-convert-excel-chamcong.md mục 4.2, 4.3, 4.6; chi tiết: dist/pat-ma-hoa.md.
(() => {
  'use strict';

  const MAGIC = new Uint8Array([0x50, 0x4C, 0x50, 0x41, 0x54, 0x32]); // "PLPAT2"
  const SALT_LEN = 16;
  const IV_LEN = 12;
  const TAG_LEN = 16;
  const PBKDF2_VONG = 600000;
  const MIN_PASS = 12;
  const DO_DAI_TOI_THIEU = MAGIC.length + SALT_LEN + IV_LEN + TAG_LEN;

  function taoLoi(code, message, cause) {
    const e = new Error(message);
    e.code = code;
    if (cause) e.cause = cause;
    return e;
  }

  // Lấy crypto.subtle; trang mở qua http:// không an toàn (không phải localhost) sẽ không có.
  function laySubtle() {
    const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
    if (!c || !c.subtle || typeof c.getRandomValues !== 'function') {
      // Chưa có mã phù hợp trong bảng 4.6 — dùng tạm 'LOI_PAT', cần chốt.
      throw taoLoi('LOI_PAT',
        'Trình duyệt không hỗ trợ Web Crypto (crypto.subtle). Hãy mở trang bằng Chrome/Edge qua https hoặc file cục bộ.');
    }
    return c;
  }

  // Chấp nhận Uint8Array (và Buffer của Node, vốn là Uint8Array) hoặc ArrayBuffer.
  function thanhBytes(x, tenThamSo) {
    if (x instanceof Uint8Array) return x;
    if (x instanceof ArrayBuffer) return new Uint8Array(x);
    throw taoLoi('LOI_PAT', `Tham số ${tenThamSo} phải là Uint8Array.`);
  }

  function batDauBangMagic(bytes) {
    for (let i = 0; i < MAGIC.length; i++) if (bytes[i] !== MAGIC[i]) return false;
    return true;
  }

  // Chuẩn hóa NFC để cùng một passphrase tiếng Việt gõ bằng bộ gõ khác nhau vẫn ra cùng khóa.
  function maPassphrase(passphrase) {
    return new TextEncoder().encode(String(passphrase).normalize('NFC'));
  }

  async function danXuatKhoa(subtle, passphrase, salt, congDung) {
    const khoaGoc = await subtle.importKey('raw', maPassphrase(passphrase), 'PBKDF2', false, ['deriveKey']);
    return subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_VONG },
      khoaGoc,
      { name: 'AES-GCM', length: 256 },
      false,
      [congDung]
    );
  }

  // maHoa(plainBytes, passphrase) → Promise<Uint8Array> nội dung file PLPAT2 hoàn chỉnh.
  async function maHoa(plainBytes, passphrase) {
    const c = laySubtle();
    const plain = thanhBytes(plainBytes, 'plainBytes');
    if (typeof passphrase !== 'string' || passphrase.length < MIN_PASS) {
      // Chưa có mã phù hợp trong bảng 4.6 — dùng tạm 'LOI_PAT', cần chốt.
      throw taoLoi('LOI_PAT', `Passphrase tối thiểu ${MIN_PASS} ký tự.`);
    }
    const salt = c.getRandomValues(new Uint8Array(SALT_LEN));
    const iv = c.getRandomValues(new Uint8Array(IV_LEN));
    const khoa = await danXuatKhoa(c.subtle, passphrase, salt, 'encrypt');
    const banMaVaTag = new Uint8Array(await c.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: MAGIC, tagLength: TAG_LEN * 8 },
      khoa,
      plain
    ));
    const ketQua = new Uint8Array(MAGIC.length + SALT_LEN + IV_LEN + banMaVaTag.length);
    let o = 0;
    ketQua.set(MAGIC, o); o += MAGIC.length;
    ketQua.set(salt, o); o += SALT_LEN;
    ketQua.set(iv, o); o += IV_LEN;
    ketQua.set(banMaVaTag, o);
    return ketQua;
  }

  // giaiMa(fileBytes, passphrase) → Promise<Uint8Array> nội dung gốc.
  // Mọi lỗi về dữ liệu (quá ngắn, sai magic, sai passphrase, bị sửa) → code 'PAT_SAI_PASSPHRASE'
  // (bảng 4.6: "sai passphrase hoặc dữ liệu hỏng"); message phân biệt từng trường hợp.
  async function giaiMa(fileBytes, passphrase) {
    const c = laySubtle();
    const file = thanhBytes(fileBytes, 'fileBytes');
    if (file.length < DO_DAI_TOI_THIEU) {
      throw taoLoi('PAT_SAI_PASSPHRASE', 'File PAT mã hóa quá ngắn hoặc bị cắt cụt.');
    }
    if (!batDauBangMagic(file)) {
      throw taoLoi('PAT_SAI_PASSPHRASE',
        'File PAT không đúng định dạng PLPAT2 (có thể là bản cũ PLPAT1 — cần mã hóa lại).');
    }
    let o = MAGIC.length;
    const salt = file.slice(o, o += SALT_LEN);
    const iv = file.slice(o, o += IV_LEN);
    const banMaVaTag = file.slice(o);
    const khoa = await danXuatKhoa(c.subtle, String(passphrase), salt, 'decrypt');
    try {
      return new Uint8Array(await c.subtle.decrypt(
        { name: 'AES-GCM', iv, additionalData: MAGIC, tagLength: TAG_LEN * 8 },
        khoa,
        banMaVaTag
      ));
    } catch (e) {
      throw taoLoi('PAT_SAI_PASSPHRASE', 'Sai passphrase hoặc file PAT bị sửa đổi.', e);
    }
  }

  const pat = { maHoa, giaiMa, MAGIC_CHUOI: 'PLPAT2', PBKDF2_VONG };

  if (typeof window !== 'undefined') {
    window.ChamCongImport = window.ChamCongImport || {};
    window.ChamCongImport.pat = pat;
  }
  if (typeof module !== 'undefined') module.exports = pat;
})();
