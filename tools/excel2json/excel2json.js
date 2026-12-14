const XLSX = require("xlsx");
const fs = require("fs");
const path = require("path");

const input = process.argv[2];
const output = process.argv[3] || "output.json";

if (!input) {
    console.log("Usage: excel2json file.xls[x] output.json");
    process.exit(1);
}

if (!fs.existsSync(input)) {
    console.log("File not found:", input);
    process.exit(1);
}

// ===== đọc buffer (quan trọng cho .xls) =====
const buffer = fs.readFileSync(input);
const workbook = XLSX.read(buffer, { type: "buffer" });

// sheet đầu
const sheetName = workbook.SheetNames[0];
const sheet = workbook.Sheets[sheetName];

// chuyển JSON
const data = XLSX.utils.sheet_to_json(sheet, {
    defval: "",
    raw: false // giữ đúng format ngày giờ excel
});

fs.writeFileSync(output, JSON.stringify(data, null, 2), "utf8");

console.log(`Converted ${path.basename(input)} -> ${output}`);