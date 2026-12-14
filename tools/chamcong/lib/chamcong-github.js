// Đẩy các file vừa ghi lên GitHub thành MỘT commit bằng Git Data API (dist/spec-commit-github.md).
// Dùng Git Data API thay cho Contents API (PUT từng file) vì Contents API tạo một commit cho mỗi file,
// còn ở đây cả tháng chấm công cần đi chung một commit để lịch sử gọn và dễ hoàn tác.
// Không dùng DOM; fetchFn được truyền vào để chạy thử bằng Node với mock, không gọi GitHub thật.
(() => {
  'use strict';

  const CHU_REPO = 'congtynhuomphulong';
  const TEN_REPO = 'congtynhuomphulong.github.io';
  const NHANH = 'main';
  const GOC_REPO = `https://api.github.com/repos/${CHU_REPO}/${TEN_REPO}`;

  function taoLoi(code, message, them) {
    return Object.assign(new Error(message), { code }, them);
  }

  // Thông báo lỗi được hiện thẳng lên trang; che token phòng khi GitHub hay trình duyệt nhắc lại nó.
  function cheToken(s, token) {
    return String(s).split(token).join('***');
  }

  // Gọi một bước API, trả JSON đã parse. HTTP không 2xx và lỗi mạng đều thành GITHUB_HTTP để lớp
  // giao diện chỉ phải xử lý một mã; status = 0 nghĩa là không tới được GitHub (mạng, CORS).
  async function goi(fetchFn, token, buoc, method, duongDan, body) {
    const tuyChon = {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      // Bản cache của ref cũ sẽ làm bước PATCH bị 422 (không fast-forward) nên luôn hỏi lại GitHub.
      cache: 'no-store'
    };
    if (body !== undefined) {
      tuyChon.headers['Content-Type'] = 'application/json';
      tuyChon.body = JSON.stringify(body);
    }
    let r, chuoi;
    try {
      r = await fetchFn(GOC_REPO + duongDan, tuyChon);
      chuoi = await r.text();
    } catch (e) {
      throw taoLoi('GITHUB_HTTP',
        cheToken(`Không kết nối được GitHub (${buoc}): ${(e && e.message) || e}`, token), { status: 0, buoc });
    }
    let json = null;
    try { json = chuoi ? JSON.parse(chuoi) : null; } catch (e) { /* để null, xử lý ngay dưới */ }
    if (!r.ok) {
      const loiGh = cheToken((json && json.message) || chuoi || 'không có nội dung', token);
      throw taoLoi('GITHUB_HTTP', `GitHub trả ${r.status} ở bước ${buoc}: ${loiGh}`,
        { status: r.status, buoc, githubMessage: loiGh });
    }
    if (!json || (!json.sha && !(json.object && json.object.sha))) {
      // Mọi bước đều cần một sha để đi tiếp; thiếu thì dừng ngay thay vì gửi "undefined" ở bước sau.
      throw taoLoi('GITHUB_HTTP', `GitHub trả ${r.status} ở bước ${buoc} nhưng không có sha.`, { status: r.status, buoc });
    }
    return json;
  }

  /**
   * ghiLenGithub(token, danhSachFile, thongDiep, fetchFn) → Promise<{sha, soFile}>
   * danhSachFile: [{path, noiDung}], path tính từ gốc repo (vd "data/2026/t12/nv1.json").
   * Chỉ các path trong danh sách đổi; mọi file khác giữ nguyên nhờ base_tree.
   */
  async function ghiLenGithub(token, danhSachFile, thongDiep, fetchFn) {
    token = typeof token === 'string' ? token.trim() : '';
    if (!token) throw taoLoi('GITHUB_TOKEN_RONG', 'Chưa có token GitHub.');
    // Kiểm trước khi gọi mạng: danh sách hỏng thì không nên tạo blob mồ côi rồi mới lỗi ở bước tree.
    if (!Array.isArray(danhSachFile) || !danhSachFile.length ||
        danhSachFile.some(f => !f || typeof f.path !== 'string' || !f.path || typeof f.noiDung !== 'string')) {
      throw taoLoi('GITHUB_DANH_SACH_SAI', 'Danh sách file đẩy lên GitHub rỗng hoặc sai dạng {path, noiDung}.');
    }
    const f = fetchFn || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    if (!f) throw taoLoi('GITHUB_HTTP', 'Môi trường không có fetch.', { status: 0 });
    const api = (buoc, method, duongDan, body) => goi(f, token, buoc, method, duongDan, body);

    // 1–2. Commit đầu nhánh và tree của nó: tree mới dựng chồng lên đây.
    const ref = await api('đọc ref', 'GET', `/git/ref/heads/${NHANH}`);
    const shaDau = ref.object.sha;
    const commitDau = await api('đọc commit', 'GET', `/git/commits/${shaDau}`);
    const treeDau = commitDau.tree && commitDau.tree.sha;
    if (!treeDau) throw taoLoi('GITHUB_HTTP', 'GitHub không trả tree của commit đầu nhánh.', { status: 200, buoc: 'đọc commit' });

    // 3. Blob tuần tự: mỗi lần chỉ vài chục file, gọi dồn dập dễ dính giới hạn phụ (secondary rate limit).
    const tree = [];
    for (const tep of danhSachFile) {
      const blob = await api(`tạo blob ${tep.path}`, 'POST', '/git/blobs', { content: tep.noiDung, encoding: 'utf-8' });
      tree.push({ path: tep.path, mode: '100644', type: 'blob', sha: blob.sha });
    }

    // 4–5. Tree mới chỉ thay các path vừa ghi; commit mới có cha là commit đầu đã đọc ở bước 1.
    const treeMoi = await api('tạo tree', 'POST', '/git/trees', { base_tree: treeDau, tree });
    const commitMoi = await api('tạo commit', 'POST', '/git/commits',
      { message: String(thongDiep || 'Cập nhật chấm công'), tree: treeMoi.sha, parents: [shaDau] });

    // 6. force:false: nếu ai đó vừa đẩy commit khác, GitHub trả 422 thay vì xóa mất commit của họ.
    await api('cập nhật nhánh', 'PATCH', `/git/refs/heads/${NHANH}`, { sha: commitMoi.sha, force: false });
    return { sha: commitMoi.sha, soFile: tree.length };
  }

  const github = { ghiLenGithub, CHU_REPO, TEN_REPO, NHANH };

  if (typeof window !== 'undefined') {
    window.ChamCongImport = window.ChamCongImport || {};
    window.ChamCongImport.github = github;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = github;
})();
