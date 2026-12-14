# excel2json – Hướng dẫn sử dụng

Công cụ dòng lệnh chuyển **sheet đầu tiên** của file Excel (`.xls` hoặc `.xlsx`) thành file **JSON**.
Mỗi dòng trong Excel thành một object, dòng đầu tiên (tiêu đề cột) được dùng làm tên trường.

```
excel2json DanhSach.xlsx DanhSach.json
```

---

## 1. Dùng nhanh: nhấp đúp `run.cmd` (không cần gõ lệnh)

Máy nhận **không cần cài Node.js** hay thứ gì khác – file `excel2json.exe` đã chứa sẵn mọi thứ.

**Yêu cầu:** Windows 10 hoặc 11, bản 64-bit.

1. Copy **cả thư mục `exe\`** sang máy kia (USB, ổ mạng, Zalo… đều được). Thư mục gồm:
   - `excel2json.exe` – chương trình chuyển đổi
   - `run.cmd` + `run.ps1` – giao diện chọn file bằng hộp thoại
   - `setup.cmd` – cài vào PATH để dùng bằng dòng lệnh (mục 2)
   - `huong_dan.md` – tài liệu này
2. Nhấp đúp `run.cmd`, rồi làm theo câu dẫn trong cửa sổ:
   1. **Vui long chon file excel chua data** → hộp thoại chọn file hiện ra (chỉ lọc file Excel).
   2. **Vui long chon folder chua JSON output** → hộp thoại chọn folder hiện ra
      (mặc định mở sẵn folder chứa file Excel).
3. File JSON được tạo trong folder đã chọn, **cùng tên với file Excel** (ví dụ `Ton kho.xlsx` → `Ton kho.json`).
   - Nếu file JSON đã có sẵn, chương trình hỏi có ghi đè không.
   - Xong một file, có thể mở folder kết quả và chuyển tiếp file khác.
   - Bấm *Cancel* ở hộp thoại thì có lựa chọn chọn lại, kéo thả đường dẫn vào cửa sổ, hoặc thoát.

> Mẹo: kéo thả file Excel thả thẳng lên `run.cmd` để bỏ qua bước 1.
>
> Chữ trong cửa sổ cmd viết **không dấu** để không bị lỗi hiển thị; script không đổi font hay cỡ chữ của cửa sổ.
> `run.cmd` gọi PowerShell (có sẵn trong Windows) với `-ExecutionPolicy Bypass`, nên không cần chỉnh gì thêm.

---

## 2. Cài vào máy để dùng bằng dòng lệnh

1. Nhấp đúp `setup.cmd` (trong thư mục `exe\`).
   - Exe được copy vào `%LOCALAPPDATA%\Programs\excel2json`
   - Thư mục đó được thêm vào PATH của user hiện tại
   - **Không cần quyền Administrator**
3. **Mở cửa sổ CMD/PowerShell mới** (cửa sổ cũ chưa nhận PATH mới) rồi chạy:
   ```
   excel2json file.xlsx output.json
   ```

> Không muốn cài? Có thể chạy thẳng `excel2json.exe` ở bất kỳ đâu, chỉ cần gõ đường dẫn đầy đủ,
> ví dụ `D:\tools\excel2json.exe file.xlsx output.json`.

---

## 3. Cách dùng bằng dòng lệnh

```
excel2json <file excel> [file json đầu ra]
```

| Tham số | Bắt buộc | Ý nghĩa |
|---|---|---|
| `file excel` | Có | File `.xls` hoặc `.xlsx` cần chuyển |
| `file json đầu ra` | Không | Tên file JSON tạo ra. Bỏ trống thì mặc định là `output.json` trong thư mục hiện tại |

**Ví dụ**

```
excel2json "D:\Bao cao\Ton kho.xls" tonkho.json
```

Với file Excel:

| Mã | Tên hàng | Ngày |
|---|---|---|
| A01 | Vải nhuộm | 14/12/2026 |
| A02 | Sợi | |

Kết quả `tonkho.json`:

```json
[
  { "Mã": "A01", "Tên hàng": "Vải nhuộm", "Ngày": "12/14/26" },
  { "Mã": "A02", "Tên hàng": "Sợi", "Ngày": "" }
]
```

**Lưu ý về dữ liệu**

- Chỉ đọc **sheet đầu tiên** của file.
- Ô trống được ghi là chuỗi rỗng `""` (không bị mất cột).
- Mọi giá trị được ghi dưới dạng **chuỗi theo đúng định dạng hiển thị trong Excel** (số, ngày giờ…).
  Muốn ngày ra dạng khác thì đổi định dạng ô trong Excel trước khi chuyển.
- File JSON được ghi bằng UTF-8, giữ nguyên tiếng Việt có dấu.
- Chạy bằng dòng lệnh: nếu file đầu ra đã tồn tại, nó sẽ bị **ghi đè** không hỏi (`run.cmd` thì có hỏi).

---

## 4. Các lệnh của `setup.cmd`

| Lệnh | Việc làm |
|---|---|
| `setup.cmd` (hoặc nhấp đúp) | Cài `excel2json.exe` vào máy và thêm vào PATH. Nếu cạnh `setup.cmd` không có exe nhưng có mã nguồn, sẽ tự build trước |
| `setup.cmd install` | Giống trên, nhưng không dừng lại chờ bấm phím ở cuối |
| `setup.cmd build` | Build lại `exe\excel2json.exe` từ mã nguồn (tự cài Node.js LTS bằng `winget` nếu máy chưa có). Chạy được từ thư mục gốc hoặc từ `exe\` |
| `setup.cmd uninstall` | Xóa exe đã cài và gỡ khỏi PATH |

Chạy lại `setup.cmd` nhiều lần không sao – PATH không bị thêm trùng, exe cũ được thay bằng bản mới.

---

## 5. Build exe từ mã nguồn (dành cho người sửa code)

Cần: Node.js 18 trở lên (máy hiện tại dùng v22) và Internet cho lần build đầu.

```
cd tools\excel2json
setup.cmd build
```

hoặc làm tay:

```
npm install
npm run build
```

Kết quả: `exe\excel2json.exe` (~61 MB, đã nén GZip).

- Công cụ đóng gói: [`@yao-pkg/pkg`](https://github.com/yao-pkg/pkg) – cấu hình ở mục `"pkg"` trong `package.json`
  (target `node22-win-x64`, đầu ra `exe/`).
- Lần build đầu sẽ tải Node base binary về `%USERPROFILE%\.pkg-cache`, các lần sau dùng lại bản đã tải.
- Chạy thử không cần build: `node excel2json.js file.xlsx output.json`
- `exe/*.exe` nằm trong `.gitignore` – exe quá lớn để đưa vào git, hãy build lại khi cần hoặc gửi file exe trực tiếp.
  Các file khác trong `exe\` (`run.cmd`, `run.ps1`, `setup.cmd`, `huong_dan.md`) vẫn được commit.

---

## 6. Xử lý sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| `'excel2json' is not recognized…` sau khi cài | Đóng cửa sổ dòng lệnh, mở cửa sổ **mới**. Vẫn lỗi thì chạy lại `setup.cmd` |
| Windows SmartScreen báo *"Windows protected your PC"* | Exe tự build nên chưa ký số. Bấm **More info → Run anyway** |
| Antivirus chặn hoặc xóa `excel2json.exe` | Một số phần mềm diệt virus nghi ngờ exe đóng gói bằng pkg. Thêm file/thư mục vào danh sách ngoại lệ, hoặc dùng `node excel2json.js` thay thế |
| `File not found: …` | Kiểm tra lại đường dẫn; đường dẫn có dấu cách phải đặt trong ngoặc kép `"…"` |
| `setup.cmd build` báo không có winget | Tải Node.js LTS tại https://nodejs.org, cài xong mở cửa sổ mới rồi chạy lại |
| Build lỗi khi tải Node base binary (mạng công ty chặn GitHub) | Build trên máy có mạng thông thoáng, hoặc copy thư mục `%USERPROFILE%\.pkg-cache` từ máy đã build được sang |
| Nhấp đúp `run.cmd` mà cửa sổ đóng ngay / báo không tìm thấy `run.ps1` | `run.cmd` và `run.ps1` phải nằm chung thư mục (cùng `excel2json.exe`). Copy cả thư mục `exe\` |
| `run.cmd` báo không tìm thấy `excel2json.exe` | Để `excel2json.exe` cạnh `run.cmd`, hoặc chạy `setup.cmd` để cài vào PATH |
| Hộp thoại chọn file không hiện | Có thể nó nằm sau cửa sổ khác – xem trên thanh taskbar, hoặc bấm Alt+Tab |
| Không copy được exe khi cài | `excel2json.exe` đang chạy ở cửa sổ khác – đóng nó rồi chạy lại `setup.cmd` |

---

## 7. Các file trong thư mục

| File | Vai trò |
|---|---|
| `excel2json.js` | Mã nguồn chính |
| `package.json` | Khai báo thư viện (`xlsx`) và cấu hình build exe |
| `setup.cmd` | Cài / build / gỡ công cụ |
| `huong_dan.md` | Tài liệu này |
| `exe\` | **Gói mang sang máy khác** |
| `exe\excel2json.exe` | File exe sau khi build (không commit lên git) |
| `exe\run.cmd`, `exe\run.ps1` | Nhấp đúp `run.cmd` để chọn file bằng hộp thoại |
| `exe\setup.cmd`, `exe\huong_dan.md` | Bản sao của `setup.cmd` và tài liệu này, đi kèm gói |
