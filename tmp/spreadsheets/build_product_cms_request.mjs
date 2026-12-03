import fs from "node:fs/promises";
import path from "node:path";
import { SpreadsheetFile, Workbook } from "@oai/artifact-tool";

const root = "/Users/a1234/Documents/GitHub/linea-menu-magic";
const outputDir = path.join(root, "outputs/wincyc-product-cms-request");
const previewDir = path.join(root, "tmp/spreadsheets/product-cms-previews");
await fs.mkdir(outputDir, { recursive: true });
await fs.mkdir(previewDir, { recursive: true });

const workbook = Workbook.create();
const font = "Arial";
const C = {
  ink: "#171714",
  bronze: "#B98A4A",
  paper: "#FAF8F3",
  input: "#FFF5D8",
  line: "#D8D1C5",
  grey: "#6E6A63",
  white: "#FFFFFF",
};

const families = [
  "Soft Trims — Webbing & Tape",
  "Laces & Ribbons",
  "Metal & Hardware Accessories",
  "Buttons",
  "Zippers",
];

const categories = [
  "Hook & Loop",
  "Elastic Tape & Braided Elastic",
  "Bias & Mattress Tape",
  "Polypropylene & Cotton/Poly/TC Webbing",
  "Bag, Case & Sofa Webbing",
  "Camouflage & Reflective Webbing/Vest",
  "Trousers Waistband & Labels",
  "Traditional Jacquard Tape",
  "Cotton & Nylon Lace",
  "Elastic Lace & Embroidered Net",
  "Satin, Grosgrain & Velvet Ribbons",
  "Bows & Trimmings",
  "D-Rings & O-Rings",
  "Buckles & Cord Locks",
  "Eyelets & Rivets",
  "Metal Pendants & Custom Brand Badges",
  "Polyester Buttons",
  "Metal & Shank Buttons",
  "Horn & Shell Buttons",
  "Snap Fasteners & Jeans Buttons",
  "Metal Zippers",
  "Nylon Coil Zippers",
  "Plastic/Vislon Zippers",
  "Waterproof & Invisible Zippers",
  "Zipper Pullers & Sliders",
];

const materials = ["Zinc Alloy", "Brass", "Stainless Steel", "Aluminium", "Iron", "Polyester", "Nylon", "Cotton", "Horn", "Shell", "Rubber"];
const attachments = ["Sew-Through", "Shank", "Tack", "Snap", "Rivet", "Sew-On"];
const compliance = ["REACH", "CPSIA", "Oeko-Tex Standard 100", "California Prop 65", "EN 1811 Nickel Release"];
const yesNo = ["Yes", "No"];
const statuses = ["Draft", "Active", "Archived"];
const moqUnits = ["pcs", "set", "pair", "metre", "yard", "roll"];
const nickelValues = ["Unknown", "Yes", "No"];
const assetFormats = ["OBJ", "OBJ + MTL", "STL"];
const modelUnits = ["mm", "cm", "inch", "Unknown"];
const scaleStatuses = ["Unconfirmed", "Confirmed"];

const productHeaders = [
  "item_code", "name_en", "name_zh_hant", "name_zh_hans", "slug", "description_en", "description_zh_hant", "description_zh_hans",
  "status", "is_public", "product_family", "product_category", "material", "attachment", "face_style", "hole_count",
  "logo_customisable", "moq_qty", "moq_unit", "lead_time_min_days", "lead_time_max_days", "sample_time_days", "origin",
  "tensile_strength", "wash_resistance", "nickel_release_compliant", "compliance_standards", "notes",
];

const sizeHeaders = ["item_code", "size_primary_mm", "size_secondary_mm", "size_label", "weight_g", "thickness_mm", "is_default", "sort_order"];
const colourHeaders = ["item_code", "colour_name_en", "colour_name_zh_hant", "colour_name_zh_hans", "hex", "sort_order"];
const finishHeaders = ["item_code", "cyc_finish_code", "is_default", "sort_order"];
const imageHeaders = ["item_code", "image_file", "alt_text", "is_primary", "sort_order"];
const modelHeaders = ["item_code", "asset_format", "obj_file", "mtl_file", "stl_file", "model_unit", "reference_dimension_mm", "scale_status", "part_zone_names", "branding_group_names", "notes"];

const fieldGuide = [
  ["Product Master", "item_code", "產品編號／SKU", "Required before publish", "Text", "每個產品的唯一編號"],
  ["Product Master", "name_en", "英文產品名稱", "Required", "Text", "CMS主要產品名稱"],
  ["Product Master", "name_zh_hant", "繁體產品名稱", "Recommended", "Text", ""],
  ["Product Master", "name_zh_hans", "簡體產品名稱", "Optional", "Text", ""],
  ["Product Master", "slug", "網址名稱", "Required", "Lowercase text", "例如 metal-shank-button"],
  ["Product Master", "description_en", "英文產品描述", "Recommended", "Long text", ""],
  ["Product Master", "description_zh_hant", "繁體產品描述", "Recommended", "Long text", ""],
  ["Product Master", "description_zh_hans", "簡體產品描述", "Optional", "Long text", ""],
  ["Product Master", "status", "CMS狀態", "Required", "Dropdown", "Draft / Active / Archived"],
  ["Product Master", "is_public", "網站公開", "Required", "Dropdown", "Yes / No"],
  ["Product Master", "product_family", "產品系列", "Recommended", "Dropdown", "現有CMS系列"],
  ["Product Master", "product_category", "產品分類", "Recommended", "Dropdown", "現有CMS分類"],
  ["Product Master", "material", "物料", "Recommended", "Dropdown", "現有CMS物料"],
  ["Product Master", "attachment", "安裝／連接方式", "Optional", "Dropdown", "Sew-Through / Shank / Tack / Snap / Rivet / Sew-On"],
  ["Product Master", "face_style", "正面款式", "Optional", "Text", ""],
  ["Product Master", "hole_count", "孔數", "Optional", "Whole number", ""],
  ["Product Master", "logo_customisable", "可訂製Logo", "Optional", "Dropdown", "Yes / No"],
  ["Product Master", "moq_qty", "最低訂購量", "Optional", "Whole number", ""],
  ["Product Master", "moq_unit", "最低訂購量單位", "Optional", "Dropdown", "pcs / set / pair / metre / yard / roll"],
  ["Product Master", "lead_time_min_days", "最短生產期（日）", "Optional", "Whole number", ""],
  ["Product Master", "lead_time_max_days", "最長生產期（日）", "Optional", "Whole number", ""],
  ["Product Master", "sample_time_days", "樣辦時間（日）", "Optional", "Whole number", ""],
  ["Product Master", "origin", "產地", "Optional", "Text", ""],
  ["Product Master", "tensile_strength", "拉力強度", "Optional", "Text", "連同單位填寫"],
  ["Product Master", "wash_resistance", "耐洗資料", "Optional", "Text", ""],
  ["Product Master", "nickel_release_compliant", "鎳釋放符合要求", "Optional", "Dropdown", "Unknown / Yes / No"],
  ["Product Master", "compliance_standards", "合規標準", "Optional", "Semicolon list", "多項請以分號分隔"],
  ["Size Variants", "size_primary_mm", "主要尺寸（mm）", "Required per size", "Decimal", "每個尺寸一行"],
  ["Size Variants", "size_secondary_mm", "次要尺寸（mm）", "Optional", "Decimal", ""],
  ["Size Variants", "size_label", "尺寸名稱", "Optional", "Text", "例如 16L 或 20 × 15"],
  ["Size Variants", "weight_g", "重量（g）", "Optional", "Decimal", ""],
  ["Size Variants", "thickness_mm", "厚度（mm）", "Optional", "Decimal", ""],
  ["Size Variants", "is_default", "預設尺寸", "Required per size", "Dropdown", "每個產品只可有一個預設尺寸"],
  ["Colours", "colour_name_en", "英文顏色名稱", "Required per colour", "Text", "非金屬產品使用"],
  ["Colours", "colour_name_zh_hant", "繁體顏色名稱", "Optional", "Text", ""],
  ["Colours", "hex", "HEX顏色", "Optional", "#RRGGBB", "例如 #112233"],
  ["Finishes", "cyc_finish_code", "CYC Finish Code", "System managed", "Text", "Finish Calibration完成後由項目團隊建立，WIN-CYC毋須填寫"],
  ["Images", "image_file", "產品圖片檔名", "Required per image", "File name", "每張圖片一行"],
  ["Images", "alt_text", "圖片說明", "Recommended", "Text", ""],
  ["Images", "is_primary", "主要圖片", "Required per image", "Dropdown", "每個產品只可有一張主要圖片"],
  ["3D Assets", "asset_format", "3D格式", "Required when 3D is provided", "Dropdown", "OBJ / OBJ + MTL / STL"],
  ["3D Assets", "obj_file", "OBJ檔名", "Conditional", "File name", "選擇OBJ格式時填寫"],
  ["3D Assets", "mtl_file", "MTL檔名", "Conditional", "File name", "OBJ + MTL時填寫"],
  ["3D Assets", "stl_file", "STL檔名", "Conditional", "File name", "選擇STL格式時填寫"],
  ["3D Assets", "model_unit", "模型單位", "Required", "Dropdown", "mm / cm / inch / Unknown"],
  ["3D Assets", "reference_dimension_mm", "已知參考尺寸（mm）", "Recommended", "Decimal", "用於確認模型比例"],
  ["3D Assets", "part_zone_names", "部件／區域名稱", "Optional", "Semicolon list", "多項請以分號分隔"],
  ["3D Assets", "branding_group_names", "可加Logo／文字區域", "Optional", "Semicolon list", "多項請以分號分隔"],
];

function colLetter(index) {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function setupInputSheet(name, title, note, headers, rowCount = 300) {
  const sheet = workbook.worksheets.add(name);
  sheet.showGridLines = false;
  sheet.getRange("A2").values = [[title]];
  sheet.getRange("A2").format.font = { name: font, size: 15, bold: true, color: C.ink };
  sheet.getRange("A3").values = [[note]];
  sheet.getRange("A3").format.font = { name: font, size: 10, italic: true, color: C.grey };
  const last = colLetter(headers.length - 1);
  sheet.getRange(`A5:${last}5`).values = [headers];
  sheet.getRange(`A5:${last}5`).format = {
    fill: C.ink,
    font: { name: font, size: 10, bold: true, color: C.white },
    horizontalAlignment: "center",
    verticalAlignment: "center",
    wrapText: true,
    borders: { preset: "inside", style: "thin", color: C.white },
  };
  sheet.getRange(`A6:${last}${5 + rowCount}`).format = {
    fill: C.input,
    font: { name: font, size: 10, color: C.ink },
    verticalAlignment: "center",
    borders: { bottom: { style: "thin", color: "#ECE6DA" } },
  };
  sheet.getRange(`A5:${last}${5 + rowCount}`).format.rowHeight = 24;
  sheet.getRange(`A5:${last}5`).format.rowHeight = 34;
  sheet.freezePanes.freezeRows(5);
  sheet.tabColor = C.bronze;
  return sheet;
}

const guide = workbook.worksheets.add("Field Guide");
guide.showGridLines = false;
guide.getRange("A2").values = [["WIN-CYC Product CMS Data Request"]];
guide.getRange("A2").format.font = { name: font, size: 15, bold: true, color: C.ink };
guide.getRange("A3").values = [["請先閱讀欄位說明，再按Product Code／SKU填寫各資料分頁。黃色儲存格為WIN-CYC輸入區。"]];
guide.getRange("A3").format.font = { name: font, size: 10, italic: true, color: C.grey };
guide.getRange("A5:F5").values = [["Tab", "Field", "繁體中文", "Required", "Format", "Notes"]];
guide.getRange(`A6:F${5 + fieldGuide.length}`).values = fieldGuide;
guide.getRange("A5:F5").format = { fill: C.ink, font: { name: font, size: 10, bold: true, color: C.white }, horizontalAlignment: "center", verticalAlignment: "center" };
guide.getRange(`A6:F${5 + fieldGuide.length}`).format = { font: { name: font, size: 10, color: C.ink }, verticalAlignment: "top", wrapText: true, borders: { bottom: { style: "thin", color: C.line } } };
guide.getRange("A5:F5").format.rowHeight = 28;
guide.getRange(`A6:F${5 + fieldGuide.length}`).format.rowHeight = 34;
for (const [col, width] of [["A",18],["B",28],["C",24],["D",22],["E",18],["F",42]]) guide.getRange(`${col}1:${col}${5 + fieldGuide.length}`).format.columnWidth = width;
guide.freezePanes.freezeRows(5);
guide.tabColor = C.ink;

const product = setupInputSheet("Product Master", "Product Master", "每個產品一行。Product Code／SKU必須與其他分頁一致。", productHeaders);
const size = setupInputSheet("Size Variants", "Size Variants", "每個尺寸一行，同一產品可以有多行。", sizeHeaders);
const colours = setupInputSheet("Colours", "Colours", "非金屬產品使用。每個顏色一行。", colourHeaders);
const finishes = setupInputSheet("Finishes", "System-managed Finish Mapping", "Finish Calibration完成後由項目團隊建立及管理；WIN-CYC毋須在此分頁填寫。", finishHeaders);
const images = setupInputSheet("Images", "Product Images", "每張圖片一行。圖片檔名需要與提交的檔案一致。", imageHeaders);
const models = setupInputSheet("3D Assets", "3D Assets", "每個產品一行。請按格式填寫OBJ／MTL／STL檔名。", modelHeaders);

for (let i = 0; i < productHeaders.length; i++) {
  const col = colLetter(i);
  const width = productHeaders[i].includes("description") ? 34 : productHeaders[i].includes("notes") ? 28 : 18;
  product.getRange(`${col}1:${col}305`).format.columnWidth = width;
}
for (const [sheet, headers] of [[size,sizeHeaders],[colours,colourHeaders],[finishes,finishHeaders],[images,imageHeaders],[models,modelHeaders]]) {
  for (let i = 0; i < headers.length; i++) {
    const col = colLetter(i);
    const width = headers[i].includes("notes") || headers[i].includes("names") || headers[i].includes("alt_text") ? 30 : 20;
    sheet.getRange(`${col}1:${col}305`).format.columnWidth = width;
  }
}

finishes.getRange("A6:D305").format.fill = "#F0EEE9";
finishes.getRange("A6:D305").format.font = { name: font, size: 10, italic: true, color: C.grey };

for (const range of ["P6:P305", "R6:R305", "T6:V305"]) product.getRange(range).format.numberFormat = "0";
for (const range of ["B6:C305", "E6:F305"]) size.getRange(range).format.numberFormat = "0.00";
size.getRange("H6:H305").format.numberFormat = "0";
colours.getRange("F6:F305").format.numberFormat = "0";
finishes.getRange("D6:D305").format.numberFormat = "0";
images.getRange("E6:E305").format.numberFormat = "0";
models.getRange("G6:G305").format.numberFormat = "0.00";

const lookups = workbook.worksheets.add("Lookups");
lookups.showGridLines = false;
const lookupSets = [
  ["Product Family", families], ["Product Category", categories], ["Material", materials], ["Attachment", attachments],
  ["Yes / No", yesNo], ["Status", statuses], ["MOQ Unit", moqUnits], ["Nickel", nickelValues],
  ["3D Asset Format", assetFormats], ["Model Unit", modelUnits], ["Scale Status", scaleStatuses], ["Compliance", compliance],
];
lookupSets.forEach(([heading, values], i) => {
  const col = colLetter(i);
  lookups.getRange(`${col}2`).values = [[heading]];
  lookups.getRange(`${col}2`).format = { fill: C.ink, font: { name: font, size: 10, bold: true, color: C.white }, wrapText: true };
  lookups.getRange(`${col}3:${col}${2 + values.length}`).values = values.map((v) => [v]);
  lookups.getRange(`${col}3:${col}${2 + values.length}`).format = { font: { name: font, size: 10, color: C.ink }, fill: C.paper, wrapText: true };
  lookups.getRange(`${col}1:${col}${2 + values.length}`).format.columnWidth = 26;
});
lookups.tabColor = C.grey;
lookups.freezePanes.freezeRows(2);

const addListValidation = (sheet, range, source) => {
  sheet.dataValidations.add({ range, rule: { type: "list", formula1: source }, ignoreBlanks: true, inCellDropDown: true });
};
addListValidation(product, "I6:I305", "Lookups!$F$3:$F$5");
addListValidation(product, "J6:J305", "Lookups!$E$3:$E$4");
addListValidation(product, "K6:K305", "Lookups!$A$3:$A$7");
addListValidation(product, "L6:L305", "Lookups!$B$3:$B$27");
addListValidation(product, "M6:M305", "Lookups!$C$3:$C$13");
addListValidation(product, "N6:N305", "Lookups!$D$3:$D$8");
addListValidation(product, "Q6:Q305", "Lookups!$E$3:$E$4");
addListValidation(product, "S6:S305", "Lookups!$G$3:$G$8");
addListValidation(product, "Z6:Z305", "Lookups!$H$3:$H$5");
addListValidation(size, "G6:G305", "Lookups!$E$3:$E$4");
addListValidation(images, "D6:D305", "Lookups!$E$3:$E$4");
addListValidation(models, "B6:B305", "Lookups!$I$3:$I$5");
addListValidation(models, "F6:F305", "Lookups!$J$3:$J$6");
addListValidation(models, "H6:H305", "Lookups!$K$3:$K$4");

workbook.recalculate();

const previewSpecs = [
  ["Field Guide", "A1:F25", "field-guide.png"],
  ["Product Master", "A1:L12", "product-master.png"],
  ["Size Variants", "A1:H12", "size-variants.png"],
  ["Colours", "A1:F12", "colours.png"],
  ["Finishes", "A1:D12", "finishes.png"],
  ["Images", "A1:E12", "images.png"],
  ["3D Assets", "A1:K12", "3d-assets.png"],
  ["Lookups", "A1:L28", "lookups.png"],
];
for (const [sheetName, range, file] of previewSpecs) {
  const blob = await workbook.render({ sheetName, range, scale: 1, format: "png" });
  await fs.writeFile(path.join(previewDir, file), new Uint8Array(await blob.arrayBuffer()));
}

const xlsx = await SpreadsheetFile.exportXlsx(workbook);
const xlsxPath = path.join(outputDir, "WIN-CYC_Product_CMS_Data_Request.xlsx");
await xlsx.save(xlsxPath);

const flatCsvHeaders = [
  ...productHeaders,
  "size_variants_semicolon_list", "colour_options_semicolon_list",
  "product_image_files_semicolon_list", "primary_image_file", "image_alt_text_semicolon_list",
  ...modelHeaders.slice(1),
];
const csvPath = path.join(outputDir, "WIN-CYC_Product_CMS_Data_Request.csv");
await fs.writeFile(csvPath, `${flatCsvHeaders.join(",")}\n`, "utf8");

const inspect = await workbook.inspect({ kind: "sheet,table", maxChars: 5000, tableMaxRows: 8, tableMaxCols: 12 });
console.log(inspect.ndjson);
const formulaErrors = await workbook.inspect({
  kind: "match",
  searchTerm: "#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A",
  options: { useRegex: true, maxResults: 300 },
});
console.log(formulaErrors.ndjson);
console.log(JSON.stringify({ xlsxPath, csvPath, previewDir }, null, 2));
