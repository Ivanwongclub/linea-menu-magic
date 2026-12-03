import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Presentation, PresentationFile } from "@oai/artifact-tool";

const workspaceDir = "/Users/a1234/Documents/GitHub/linea-menu-magic";
const SKILL_DIR = "/Users/a1234/.codex/plugins/cache/openai-primary-runtime/presentations/26.1118.11504/skills/presentations";
const RUNTIME_PYTHON = "/Users/a1234/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3";
const buildDir = path.join(workspaceDir, "tmp/presentations/wincyc-client-proposal");
const previewDir = path.join(buildDir, "previews");
const outputPdfDir = path.join(workspaceDir, "output/pdf");
const outputPptxDir = path.join(workspaceDir, "output/pptx");
const pdfPath = path.join(outputPdfDir, "WIN-CYC_Digital_Product_Platform_Enhancement_Proposal_2026-11.pdf");
const pptxPath = path.join(outputPptxDir, "WIN-CYC_Digital_Product_Platform_Enhancement_Proposal_2026-11.pptx");

const W = 1280;
const H = 720;
const FONT = "Arial Unicode MS";
const C = {
  ink: "#171714",
  ivory: "#F2EEE5",
  paper: "#FAF8F3",
  bronze: "#B98A4A",
  bronze2: "#D3B27A",
  red: "#B95852",
  grey: "#6E6A63",
  line: "#D8D1C5",
  white: "#FFFFFF",
  green: "#3F6B5B",
};

const A = (...segments) => path.join(workspaceDir, ...segments);
const IMG = {
  logoBlack: A("public", "wincyc.svg"),
  logoWhite: A("public", "wincyc-white.svg"),
  cover: A("src", "assets", "products", "metal-button.jpg"),
  editor: A("reports", "deck", "02-editor-first-open.png"),
  scope1: A("src", "assets", "products", "hardware-category.jpg"),
  scope2: A("public", "images", "studio", "workflow-4-production.webp"),
  scope3: A("src", "assets", "products", "mega-products-grid.jpg"),
  scope4: A("src", "assets", "hero-image.jpg"),
  editorDetail: A("reports", "deck", "25-manufacturing-strip.png"),
  finishesPhysical: A("public", "images", "sustainable", "sustainable-metal-colours.jpg"),
  finishesDigital: A("reports", "4-materials.png"),
  pantoneProduct: A("src", "assets", "products", "brand-button.jpg"),
  layers: A("reports", "deck", "13-layers-list.png"),
  workflow: A("public", "images", "studio", "workflow-3-spec.webp"),
  cms: A("reports", "deck", "16-cms-upload.png"),
  website: A("src", "assets", "about-showroom.jpg"),
  production: A("src", "assets", "factory-production.jpg"),
  close: A("public", "images", "studio", "workflow-1-concept.webp"),
};

const imageAssets = new Map();
for (const imagePath of Object.values(IMG)) {
  const bytes = await fs.readFile(imagePath);
  imageAssets.set(
    imagePath,
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  );
}

function imageContentType(imagePath) {
  const ext = path.extname(imagePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".svg") return "image/svg+xml";
  throw new Error(`Unsupported image type: ${imagePath}`);
}

await fs.mkdir(buildDir, { recursive: true });
await fs.mkdir(previewDir, { recursive: true });
await fs.mkdir(outputPdfDir, { recursive: true });
await fs.mkdir(outputPptxDir, { recursive: true });

const presentation = Presentation.create({ slideSize: { width: W, height: H } });

function addText(slide, text, position, opts = {}) {
  const box = slide.shapes.add({
    geometry: "textbox",
    position,
    fill: "none",
    line: { style: "solid", fill: "none", width: 0 },
  });
  box.text = text;
  box.text.style = {
    typeface: FONT,
    fontSize: opts.fontSize ?? "18pt",
    color: opts.color ?? C.ink,
    bold: opts.bold ?? false,
    alignment: opts.alignment ?? "left",
    verticalAlignment: opts.verticalAlignment ?? "top",
  };
  return box;
}

function addRect(slide, position, fill, lineFill = fill, lineWidth = 0, geometry = "rect") {
  return slide.shapes.add({
    geometry,
    position,
    fill,
    line: { style: "solid", fill: lineFill, width: lineWidth },
  });
}

function addImage(slide, imagePath, position, fit = "cover", crop) {
  return slide.images.add({
    blob: imageAssets.get(imagePath),
    contentType: imageContentType(imagePath),
    alt: path.basename(imagePath),
    position,
    fit,
    ...(crop ? { crop } : {}),
  });
}

function addFooter(slide, page, dark = false) {
  addText(slide, "WIN-CYC DIGITAL PRODUCT PLATFORM", { left: 54, top: 680, width: 390, height: 20 }, {
    fontSize: "8pt", color: dark ? "#C9C4BA" : "#8A857D", bold: true,
  });
  addText(slide, String(page).padStart(2, "0"), { left: 1185, top: 677, width: 45, height: 24 }, {
    fontSize: "9pt", color: dark ? C.bronze2 : C.bronze, bold: true, alignment: "right",
  });
}

function addHeader(slide, title, page, opts = {}) {
  const dark = opts.dark ?? false;
  addText(slide, title, { left: 64, top: 48, width: 1030, height: 56 }, {
    fontSize: "28pt", color: dark ? C.white : C.ink, bold: true,
  });
  addRect(slide, { left: 64, top: 117, width: 66, height: 4 }, C.bronze);
  addFooter(slide, page, dark);
}

function addKicker(slide, text, x, y, color = C.bronze) {
  addText(slide, text.toUpperCase(), { left: x, top: y, width: 350, height: 22 }, {
    fontSize: "9pt", color, bold: true,
  });
}

function addNumberedPoint(slide, number, title, body, x, y, width, dark = false) {
  addText(slide, number, { left: x, top: y, width: 50, height: 34 }, {
    fontSize: "12pt", color: C.bronze, bold: true,
  });
  addText(slide, title, { left: x + 55, top: y - 2, width: width - 55, height: 34 }, {
    fontSize: "18pt", color: dark ? C.white : C.ink, bold: true,
  });
  addText(slide, body, { left: x + 55, top: y + 36, width: width - 55, height: 62 }, {
    fontSize: "12pt", color: dark ? "#D4CEC4" : C.grey,
  });
}

function addStep(slide, number, title, body, x, y, width, fill = C.paper) {
  addRect(slide, { left: x, top: y, width, height: 172 }, fill, C.line, 1);
  addText(slide, number, { left: x + 22, top: y + 20, width: 42, height: 30 }, { fontSize: "12pt", color: C.bronze, bold: true });
  addText(slide, title, { left: x + 22, top: y + 60, width: width - 44, height: 36 }, { fontSize: "17pt", bold: true });
  addText(slide, body, { left: x + 22, top: y + 104, width: width - 44, height: 52 }, { fontSize: "11pt", color: C.grey });
}

// 1. Cover
{
  const s = presentation.slides.add();
  s.background.fill = C.ink;
  addImage(s, IMG.cover, { left: 665, top: 0, width: 615, height: 720 }, "cover", { left: 0.08, top: 0, right: 0.02, bottom: 0 });
  addRect(s, { left: 0, top: 0, width: 665, height: 720 }, C.ink);
  addImage(s, IMG.logoWhite, { left: 64, top: 58, width: 190, height: 70 }, "contain");
  addKicker(s, "Client proposal", 64, 184, C.bronze2);
  addText(s, "WIN-CYC\n數碼產品平台\n升級計劃", { left: 64, top: 222, width: 520, height: 220 }, {
    fontSize: "38pt", color: C.white, bold: true,
  });
  addText(s, "3D Editor · Finish Calibration · Workflow · CMS · Website", { left: 64, top: 470, width: 520, height: 62 }, {
    fontSize: "15pt", color: "#D9D3C9",
  });
  addRect(s, { left: 64, top: 566, width: 470, height: 1 }, "#6B665E");
  addText(s, "目標交付：30 November 2026", { left: 64, top: 590, width: 470, height: 32 }, {
    fontSize: "14pt", color: C.bronze2, bold: true,
  });
  addText(s, "Prepared 24 November 2026", { left: 64, top: 638, width: 320, height: 24 }, { fontSize: "9pt", color: "#AAA49B" });
}

// 2. Objectives
{
  const s = presentation.slides.add();
  s.background.fill = C.paper;
  addHeader(s, "計劃目標", 2);
  addText(s, "建立一條由產品探索、3D 設計、技術確認至訂單跟進的數碼流程。", { left: 64, top: 145, width: 570, height: 72 }, {
    fontSize: "20pt", color: C.grey,
  });
  addNumberedPoint(s, "01", "更接近實物的 3D 預覽", "以批准的 Finish Profile 統一產品與客戶設計的顯示效果。", 64, 260, 510);
  addNumberedPoint(s, "02", "縮短設計確認時間", "客戶可直接修改現有產品或上載模型，並提交可追蹤版本。", 64, 390, 510);
  addNumberedPoint(s, "03", "串連產品資料與工作流程", "產品、Finish、Artwork、狀態與輸出文件共用同一資料基礎。", 64, 520, 510);
  addImage(s, IMG.editor, { left: 650, top: 142, width: 570, height: 470 }, "cover", { left: 0.11, top: 0.06, right: 0.03, bottom: 0.03 });
  addRect(s, { left: 650, top: 142, width: 10, height: 470 }, C.bronze);
}

// 3. Four workstreams
{
  const s = presentation.slides.add();
  s.background.fill = C.ivory;
  addHeader(s, "四個交付工作流", 3);
  addText(s, "四個工作流共用產品資料、設計版本及客戶狀態，避免各系統各自維護。", { left: 64, top: 145, width: 820, height: 48 }, { fontSize: "17pt", color: C.grey });
  const items = [
    ["01", "3D Editor Enhancement", "產品及 Artwork 編輯", IMG.scope1],
    ["02", "Artwork & ERP-like Workflow", "提交、技術確認與訂單進度", IMG.scope2],
    ["03", "Product Catalogue & CMS", "結構化產品及 3D 資產", IMG.scope3],
    ["04", "Website Content Update", "前台內容與產品入口", IMG.scope4],
  ];
  items.forEach((it, i) => {
    const x = 64 + i * 292;
    addImage(s, it[3], { left: x, top: 224, width: 265, height: 210 }, "cover");
    addText(s, it[0], { left: x, top: 454, width: 40, height: 28 }, { fontSize: "10pt", color: C.bronze, bold: true });
    addText(s, it[1], { left: x, top: 486, width: 265, height: 56 }, { fontSize: "15pt", bold: true });
    addText(s, it[2], { left: x, top: 548, width: 265, height: 48 }, { fontSize: "11pt", color: C.grey });
  });
}

// 4. Editor enhancement
{
  const s = presentation.slides.add();
  s.background.fill = C.paper;
  addHeader(s, "3D Editor Enhancement", 4);
  addImage(s, IMG.editorDetail, { left: 64, top: 152, width: 720, height: 480 }, "cover", { left: 0, top: 0.01, right: 0.28, bottom: 0.02 });
  addRect(s, { left: 830, top: 152, width: 390, height: 480 }, C.ink);
  addKicker(s, "Customer design workspace", 866, 186, C.bronze2);
  addText(s, "客戶可在同一工作區完成產品配置及 Artwork 調整。", { left: 866, top: 228, width: 310, height: 92 }, { fontSize: "21pt", color: C.white, bold: true });
  const points = [
    "選擇目錄產品或上載 OBJ／STL；OBJ 可附 MTL",
    "調整尺寸、部件、Finish、文字與 Logo",
    "支援 Raised、Engraved、Printed 等表現方式",
    "輸出可追蹤設計版本，銜接技術確認及報價",
  ];
  points.forEach((p, i) => {
    addText(s, String(i + 1).padStart(2, "0"), { left: 866, top: 356 + i * 58, width: 34, height: 26 }, { fontSize: "9pt", color: C.bronze2, bold: true });
    addText(s, p, { left: 910, top: 351 + i * 58, width: 266, height: 44 }, { fontSize: "12pt", color: "#E2DDD4" });
  });
}

// 5. Finish calibration architecture
{
  const s = presentation.slides.add();
  s.background.fill = C.ivory;
  addHeader(s, "Finish Calibration 構建", 5);
  addText(s, "以實物樣板為參考，建立可批准、可版本化及可重複使用的數碼 Finish。", { left: 64, top: 145, width: 860, height: 50 }, { fontSize: "18pt", color: C.grey });
  addImage(s, IMG.finishesPhysical, { left: 64, top: 223, width: 320, height: 320 }, "cover");
  addStep(s, "01", "實物參考", "選定實物樣板與標準檢視環境。", 425, 232, 180);
  addStep(s, "02", "專業調校", "細調反射、粗糙度、拉絲、塗層與紋理。", 620, 232, 180);
  addStep(s, "03", "批准版本", "保存完整參數及版本，完成內部確認。", 815, 232, 180);
  addStep(s, "04", "客戶預覽", "同一 Finish 在不同產品保持一致顯示。", 1010, 232, 180);
  [605, 800, 995].forEach((x) => addRect(s, { left: x, top: 304, width: 15, height: 28 }, C.bronze, C.bronze, 0, "rightArrow"));
  addRect(s, { left: 425, top: 438, width: 765, height: 105 }, C.ink);
  addKicker(s, "Phase 2", 452, 461, C.bronze2);
  addText(s, "AI 先提供接近的初始 Profile，再由專業人員調校及批准。", { left: 452, top: 492, width: 690, height: 32 }, { fontSize: "15pt", color: C.white, bold: true });
  addText(s, "照片只作可選紀錄，不屬 Calibration 的必要輸入。", { left: 64, top: 580, width: 720, height: 32 }, { fontSize: "11pt", color: C.grey });
  s.speakerNotes.text = "Technical references: Nickel Institute plating guidance; CIE 015:2018 Colorimetry; Three.js MeshPhysicalMaterial documentation.";
}

// 6. Calibration outcome
{
  const s = presentation.slides.add();
  s.background.fill = C.ink;
  addHeader(s, "Finish Calibration 預期效果", 6, { dark: true });
  addImage(s, IMG.finishesDigital, { left: 64, top: 150, width: 760, height: 430 }, "cover", { left: 0, top: 0.02, right: 0, bottom: 0.38 });
  addText(s, "以統一標準建立可重用的 Finish Library", { left: 875, top: 160, width: 330, height: 92 }, { fontSize: "23pt", color: C.white, bold: true });
  const outcomes = [
    ["一致性", "同一 Finish 在不同產品維持相同調校基礎。"],
    ["接近實物", "改善金屬色、拉絲、啞面、光面與 Antique 表現。"],
    ["可追蹤", "每個批准 Profile 保留版本，舊設計不受日後修改影響。"],
    ["可擴展", "先完成代表 Finish，再按優先次序擴展整個 Finish Library。"],
  ];
  outcomes.forEach((o, i) => {
    addText(s, String(i + 1).padStart(2, "0"), { left: 875, top: 285 + i * 70, width: 36, height: 25 }, { fontSize: "9pt", color: C.bronze2, bold: true });
    addText(s, o[0], { left: 920, top: 279 + i * 70, width: 240, height: 28 }, { fontSize: "14pt", color: C.white, bold: true });
    addText(s, o[1], { left: 920, top: 309 + i * 70, width: 270, height: 38 }, { fontSize: "10pt", color: "#CBC5BB" });
  });
  addText(s, "3D 預覽屬數碼參考；最終生產確認仍以實物樣板為準。", { left: 64, top: 615, width: 900, height: 28 }, { fontSize: "10pt", color: "#B6B0A7" });
}

// 7. Pantone
{
  const s = presentation.slides.add();
  s.background.fill = C.paper;
  addHeader(s, "Pantone Code 功能規劃", 7);
  addImage(s, IMG.pantoneProduct, { left: 64, top: 150, width: 470, height: 470 }, "cover");
  addKicker(s, "Scope", 590, 160);
  addText(s, "Pantone 用於 Paint、Enamel 及 Printed Artwork。", { left: 590, top: 198, width: 580, height: 68 }, { fontSize: "23pt", bold: true });
  const chips = ["185 C", "Process Blue C", "Black 6 C", "Warm Gray 3 C"];
  const chipColors = ["#C8102E", "#0085CA", "#101820", "#BFB8AF"];
  chips.forEach((label, i) => {
    const x = 590 + (i % 2) * 285;
    const y = 305 + Math.floor(i / 2) * 84;
    addRect(s, { left: x, top: y, width: 46, height: 46 }, chipColors[i], "#D6D0C7", 1);
    addText(s, label, { left: x + 62, top: y + 7, width: 200, height: 34 }, { fontSize: "13pt", bold: true });
  });
  addText(s, "規劃功能", { left: 590, top: 484, width: 180, height: 28 }, { fontSize: "13pt", color: C.bronze, bold: true });
  addText(s, "搜尋及選擇 Pantone Code\n螢幕 HEX 預覽\n套用至指定 Artwork Layer\n在設計規格中保留 Code 及確認狀態", { left: 590, top: 520, width: 560, height: 110 }, { fontSize: "13pt", color: C.grey });
  addText(s, "電鍍 Finish 使用 WIN-CYC CYC Finish Code，不使用 Pantone。完整色庫須配合正式授權資料。", { left: 64, top: 641, width: 1080, height: 30 }, { fontSize: "10pt", color: C.grey });
}

// 8. Layer gradient
{
  const s = presentation.slides.add();
  s.background.fill = C.ivory;
  addHeader(s, "Layer Gradient 功能規劃", 8);
  addImage(s, IMG.layers, { left: 64, top: 150, width: 540, height: 470 }, "cover", { left: 0.12, top: 0.04, right: 0.32, bottom: 0.03 });
  addText(s, "以多個 Artwork Layer 建立同一色相的 Tone 漸變。", { left: 650, top: 155, width: 520, height: 70 }, { fontSize: "23pt", bold: true });
  const tones = ["#2B1D14", "#4E3220", "#754D2B", "#9D6C3D", "#C19462", "#DAB98F"];
  tones.forEach((col, i) => {
    addRect(s, { left: 690 + i * 46, top: 270, width: 110 - i * 11, height: 110 - i * 11 }, col, "#F3E8D8", 1, "ellipse");
  });
  addText(s, "核心規則", { left: 650, top: 415, width: 170, height: 28 }, { fontSize: "13pt", color: C.bronze, bold: true });
  addText(s, "每層保持一個可生產的實色 Tone\n所有層共享同一 Base Hue\n自動分配明度／飽和度階梯\n支援方向、反轉、層數、範圍及逐層微調\n輸出 Layer-by-Layer 顏色規格", { left: 650, top: 454, width: 520, height: 150 }, { fontSize: "13pt", color: C.grey });
  addText(s, "可由 Pantone 或 HEX 作為 Base Tone；衍生 Tone 屬螢幕預覽，生產色需再確認。", { left: 650, top: 618, width: 520, height: 38 }, { fontSize: "10pt", color: C.grey });
}

// 9. Workflow
{
  const s = presentation.slides.add();
  s.background.fill = C.paper;
  addHeader(s, "3D Artwork Backend 與 ERP-like Workflow", 9);
  addImage(s, IMG.workflow, { left: 64, top: 150, width: 390, height: 450 }, "cover");
  addText(s, "以清晰狀態管理客戶設計、技術確認及生產交接。", { left: 505, top: 152, width: 660, height: 64 }, { fontSize: "21pt", bold: true });
  const stages = ["Draft", "Submitted", "Technical Review", "Quotation", "Sample", "Approved", "Production Handoff"];
  stages.forEach((label, i) => {
    const x = 505 + (i % 4) * 175;
    const y = 265 + Math.floor(i / 4) * 132;
    addRect(s, { left: x, top: y, width: 150, height: 76 }, i === 6 ? C.ink : C.ivory, i === 6 ? C.ink : C.line, 1);
    addText(s, String(i + 1).padStart(2, "0"), { left: x + 14, top: y + 10, width: 48, height: 24 }, { fontSize: "8pt", color: C.bronze, bold: true });
    addText(s, label, { left: x + 14, top: y + 36, width: 124, height: 30 }, { fontSize: "11pt", color: i === 6 ? C.white : C.ink, bold: true });
  });
  addText(s, "主要輸出", { left: 505, top: 532, width: 130, height: 28 }, { fontSize: "13pt", color: C.bronze, bold: true });
  addText(s, "設計版本與 Artwork 檔案　狀態及責任人　技術備註　規格輸出　報價／樣辦參考", { left: 505, top: 570, width: 660, height: 56 }, { fontSize: "13pt", color: C.grey });
}

// 10. Catalog and CMS
{
  const s = presentation.slides.add();
  s.background.fill = C.ivory;
  addHeader(s, "Product Catalogue Database 與 CMS Update", 10);
  addImage(s, IMG.cms, { left: 64, top: 150, width: 545, height: 480 }, "cover", { left: 0.02, top: 0.11, right: 0.25, bottom: 0.25 });
  addText(s, "產品 CMS 需要涵蓋五組核心資料", { left: 660, top: 154, width: 500, height: 54 }, { fontSize: "22pt", bold: true });
  const rows = [
    ["01", "Product identity", "SKU、名稱、分類、材質、應用"],
    ["02", "Variants & availability", "尺寸、可選 Finish、顏色及 Branding 方法"],
    ["03", "Media & 3D setup", "產品圖、3D 模型、比例、部件與預設視角"],
    ["04", "Commercial guidance", "MOQ、Lead Time、下載資料及重要說明"],
    ["05", "Publishing", "多語內容、排序、可見狀態及網站預覽"],
  ];
  rows.forEach((r, i) => {
    const y = 238 + i * 76;
    addText(s, r[0], { left: 660, top: y, width: 36, height: 26 }, { fontSize: "9pt", color: C.bronze, bold: true });
    addText(s, r[1], { left: 710, top: y - 4, width: 240, height: 30 }, { fontSize: "14pt", bold: true });
    addText(s, r[2], { left: 710, top: y + 29, width: 450, height: 36 }, { fontSize: "11pt", color: C.grey });
  });
  addText(s, "CMS functions", { left: 660, top: 615, width: 150, height: 24 }, { fontSize: "10pt", color: C.bronze, bold: true });
  addText(s, "建立／編輯　批量匯入　3D 上載及預覽　Finish mapping　發布及版本管理", { left: 810, top: 611, width: 380, height: 36 }, { fontSize: "10pt", color: C.grey });
}

// 11. Website
{
  const s = presentation.slides.add();
  s.background.fill = C.ink;
  addHeader(s, "Website Frontend Content Update", 11, { dark: true });
  addImage(s, IMG.website, { left: 650, top: 0, width: 630, height: 720 }, "cover", { left: 0.04, top: 0, right: 0.12, bottom: 0 });
  addRect(s, { left: 0, top: 0, width: 650, height: 720 }, C.ink);
  addKicker(s, "Content supplied by WIN-CYC", 64, 154, C.bronze2);
  addText(s, "統一產品內容、品牌敘事及 Designer Studio 入口。", { left: 64, top: 196, width: 510, height: 104 }, { fontSize: "26pt", color: C.white, bold: true });
  const pages = [
    "Homepage 與主要導覽",
    "Product category 及 product detail",
    "Production、Sustainability、About",
    "Designer Studio 入口及行動按鈕",
    "Contact、下載內容及基本 SEO",
  ];
  pages.forEach((p, i) => {
    addText(s, String(i + 1).padStart(2, "0"), { left: 64, top: 355 + i * 52, width: 34, height: 25 }, { fontSize: "9pt", color: C.bronze2, bold: true });
    addText(s, p, { left: 108, top: 350 + i * 52, width: 430, height: 35 }, { fontSize: "13pt", color: "#E3DDD4" });
  });
  addText(s, "最終更新範圍取決於 WIN-CYC 在指定日期前提供的已批准文案、圖片及翻譯。", { left: 64, top: 635, width: 500, height: 38 }, { fontSize: "10pt", color: "#BDB6AC" });
}

// 12. Timeline
{
  const s = presentation.slides.add();
  s.background.fill = C.paper;
  addHeader(s, "Project Timeline", 12);
  addText(s, "壓縮式交付計劃，以三個大型批次推進至 30 November 2026。", { left: 64, top: 145, width: 900, height: 48 }, { fontSize: "18pt", color: C.grey });
  const batches = [
    ["BATCH 1", "24-26 NOV", "Scope lock & foundation", "確認交付範圍、資料結構及內容清單\n建立 Calibration 框架與優先 Finish 清單\n鎖定 CMS、Catalog 及 Workflow 範圍", C.bronze],
    ["BATCH 2", "27-29 NOV", "Integrated build", "整合 3D Editor、Pantone 及 Layer Gradient\n建立 Artwork workflow 與 Catalog／CMS 更新\n導入 WIN-CYC 提供的網站內容", C.red],
    ["BATCH 3", "30 NOV", "Acceptance & release", "客戶 UAT 及代表 Finish 確認\n完成前台內容檢查及系統回歸測試\n部署、操作交接及後續清單", C.green],
  ];
  batches.forEach((b, i) => {
    const x = 64 + i * 390;
    addRect(s, { left: x, top: 235, width: 350, height: 330 }, i === 1 ? C.ivory : C.paper, C.line, 1);
    addRect(s, { left: x, top: 235, width: 350, height: 10 }, b[4]);
    addText(s, b[0], { left: x + 26, top: 270, width: 120, height: 24 }, { fontSize: "9pt", color: b[4], bold: true });
    addText(s, b[1], { left: x + 190, top: 267, width: 130, height: 27 }, { fontSize: "10pt", color: C.grey, bold: true, alignment: "right" });
    addText(s, b[2], { left: x + 26, top: 320, width: 285, height: 70 }, { fontSize: "20pt", bold: true });
    addText(s, b[3], { left: x + 26, top: 420, width: 290, height: 120 }, { fontSize: "12pt", color: C.grey });
  });
  addText(s, "時間目標以現有平台基礎、WIN-CYC 於 25 November 前交付完整內容／產品資料，並提供每日確認為前提。", { left: 64, top: 610, width: 1110, height: 40 }, { fontSize: "10pt", color: C.grey });
}

// 13. Deliverables
{
  const s = presentation.slides.add();
  s.background.fill = C.ivory;
  addHeader(s, "預期交付及驗收", 13);
  addImage(s, IMG.production, { left: 64, top: 150, width: 450, height: 470 }, "cover");
  addText(s, "30 November 交付目標", { left: 565, top: 154, width: 550, height: 50 }, { fontSize: "23pt", bold: true });
  const deliverables = [
    "客戶可選擇目錄產品或上載 3D 模型進行設計",
    "Finish Calibration Workbench 可建立及批准代表 Finish",
    "Pantone Code 與多 Layer Tone Gradient 可用於 Artwork",
    "設計版本及 Artwork 狀態可沿後台流程追蹤",
    "產品資料庫與 CMS 支援主要產品、3D 及發布資料",
    "網站按 WIN-CYC 已提供內容完成前台更新",
  ];
  deliverables.forEach((d, i) => {
    addText(s, String(i + 1).padStart(2, "0"), { left: 565, top: 235 + i * 58, width: 34, height: 26 }, { fontSize: "9pt", color: C.bronze, bold: true });
    addText(s, d, { left: 610, top: 229 + i * 58, width: 560, height: 44 }, { fontSize: "13pt", color: C.ink, bold: i === 1 });
  });
  addRect(s, { left: 565, top: 590, width: 605, height: 1 }, C.line);
  addText(s, "Calibration 工具於目標日期完成；Finish Library 按優先次序持續擴展及批准。", { left: 565, top: 610, width: 605, height: 40 }, { fontSize: "10pt", color: C.grey });
}

// 14. Inputs and next step
{
  const s = presentation.slides.add();
  s.background.fill = C.ink;
  addHeader(s, "交付條件與決策點", 14, { dark: true });
  addImage(s, IMG.close, { left: 760, top: 0, width: 520, height: 720 }, "cover", { left: 0.05, top: 0, right: 0.02, bottom: 0 });
  addRect(s, { left: 0, top: 0, width: 760, height: 720 }, C.ink);
  addKicker(s, "WIN-CYC input by 25 November", 64, 150, C.bronze2);
  addText(s, "壓縮式交付需要即時內容交接及快速確認。", { left: 64, top: 195, width: 620, height: 82 }, { fontSize: "25pt", color: C.white, bold: true });
  const inputs = [
    "Website 文案、圖片及翻譯",
    "產品 Catalog 資料及優先更新範圍",
    "優先 Finish 實物樣板及批准人",
    "Pantone 授權／資料來源決定",
    "每日 UAT 及當日確認窗口",
  ];
  inputs.forEach((p, i) => {
    addText(s, String(i + 1).padStart(2, "0"), { left: 64, top: 330 + i * 50, width: 34, height: 25 }, { fontSize: "9pt", color: C.bronze2, bold: true });
    addText(s, p, { left: 110, top: 325 + i * 50, width: 500, height: 34 }, { fontSize: "14pt", color: "#E1DBD2" });
  });
  addRect(s, { left: 64, top: 600, width: 600, height: 1 }, "#5C5750");
  addText(s, "下一步：確認範圍、負責人及每日 review 時段。", { left: 64, top: 624, width: 600, height: 36 }, { fontSize: "14pt", color: C.bronze2, bold: true });
}

const draftPptx = path.join(buildDir, "candidate.pptx");
const finalizedPptx = path.join(outputPptxDir, "WIN-CYC_Digital_Product_Platform_Enhancement_Proposal_2026-11_v6.pptx");
await (await PresentationFile.exportPptx(presentation)).save(draftPptx);
const { finalizePresentation } = await import(pathToFileURL(path.join(SKILL_DIR, "container_tools/artifact_tool_utils.mjs")).href);
await finalizePresentation({
  explicitTotalSlideCount: 14,
  requiredNativeTableOwnerSlides: [],
  requiredNativeChartOwnerSlides: [],
  workspaceDir,
  candidatePath: draftPptx,
  finalPath: finalizedPptx,
  pythonExecutable: RUNTIME_PYTHON,
  integrityValidatorPath: path.join(SKILL_DIR, "container_tools/inspect_presentation_package_integrity.py"),
  layoutValidatorPath: path.join(SKILL_DIR, "container_tools/inspect_presentation_layout_geometry.py"),
  layoutArgs: ["--expected-slide-size-emu", "12192000,6858000", "--validate-heading-fit"],
  fontPolicy: { basis: "design", families: [FONT] },
  verifyArtifactToolImport: true,
  receiptPath: path.join(buildDir, "validation-v6.json"),
});
await fs.copyFile(finalizedPptx, pptxPath);

console.log(JSON.stringify({ pdfPath, pptxPath, previewDir }, null, 2));
