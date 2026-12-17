# 3D Editor — Docker Compose 部署

已設定的單機站點可按[伺服器部署手冊](server/README.md)執行 `bash deploy.sh`，包括 SQL、Worker、驗收及回滾。

正式上線前最後一步，請完成 [3D Editor 效能優化及多人壓力驗收](../docs/project/WIN-CYC-MASTER-ENHANCEMENT-PLAN.md#26-final-pre-production-review)。

前端在本機編成 `linux/amd64` 映像，再由伺服器上的 Nginx 提供。公開的
80 和 443 由 Caddy 接住，並向 Let's Encrypt 申請 `wincyc.tunebrighthk.com`
的證書。Supabase 採用官方 `self-hosted/v0.8.3` 固定版本（PostgreSQL 17），
來源和修改方式見 [supabase/UPSTREAM.md](supabase/UPSTREAM.md)。網站與 API
使用同一網址。

Docker 前端現在從容器啟動時產生的 `/runtime-config.js` 讀取公開 Supabase
URL／anon key，與 API gateway 使用相同的 `deploy/compose.env` 來源。
前端登入 401 的修正部署與驗證步驟見 [Frontend Auth configuration](FRONTEND_AUTH_CONFIG.md)。

## 從 Git 更新前端：服務器執行

SSH 登入後，在已經使用 `Ivanwongclub/linea-menu-magic` 的 `main` 分支部署的目錄執行：

```sh
cd /opt/linea3d
git pull --ff-only origin main && make update-frontend
```

`make update-frontend` 使用 Docker 編譯前端、建立 image、檢查啟動設定，然後重建
前端容器。服務器只需要原有的 Git、make、Docker Compose，不需要安裝 Node/npm。
任何步驟失敗會停止；編譯、image build 或啟動設定檢查失敗時不會替換現有前端。
使用原有 `deploy/compose.env`，其中 `SUPABASE_PUBLIC_URL` 和 `ANON_KEY` 必須正確。
完成後用無痕視窗測試 `/admin/login`。

## 日常部署：本機執行

在項目根目錄執行：

```sh
make deploy
```

流程是 **本機建前端映像 → 打包源碼並上傳 → 把映像送進伺服器 → 清掉用不到的舊映像 →
套上公開網址 → Caddy 監聽 80/443 → 啟動並等待健康檢查**。伺服器不再編譯前端。
Supabase 仍用官方映像。Edge Functions 透過掛載源碼執行。

目前預設 `ubuntu@54.179.199.234`、目錄 `/opt/linea3d`，網站是
<https://wincyc.tunebrighthk.com>。需要時可覆寫：

```sh
make deploy SERVER=ubuntu@OTHER_IP REMOTE_DIR=/opt/linea3d SSH_KEY=/path/to/key.pem
make package   # 只生成 .deploy/linea3d-src.tar.gz
make upload    # 只打包、上傳；不重啟服務
```

打包排除私鑰、實際環境設定、備份、node_modules、dist 和本機產物，只保留
Supabase 公開設定範本。服務器原有 `deploy/compose.env` 及 Docker named volumes
會繼續使用。日常部署不會執行初始化或匯入資料。

原本三個部署 `.sh` 已合併到根目錄 Makefile。上游 Supabase 的容器 entrypoint
屬於官方運行所需檔案，保持原樣。

## 服務器首次啟動

需要 `make`、Docker Engine、Docker Compose **2.24.4 或更新版本**。不需要在服務器
另外安裝 Node.js、npm 或 PostgreSQL。完整服務建議至少 4 GB RAM；20 GB
磁碟只適合作為初期測試配置，請監察資料、模型檔案和 Docker build cache 的用量。

把此項目源碼放到服務器，例如 `/opt/linea3d`，然後在項目根目錄執行：

```sh
# 只在首次執行；替換成實際對外網址。此例使用目前的主機 IP 和 HTTP 80。
make setup PUBLIC_URL=http://54.179.199.234 WEB_PORT=80

# 在服務器使用已經送上去的前端映像，並由 Caddy 公開 80/443。
make start

make status
```

開啟 `http://54.179.199.234`。AWS Security Group 需允許 TCP 80 入站；SSH
使用 TCP 22。HTTP 是暫時部署方式，配置域名後可使用下方 HTTPS 方案。

`make setup` 會生成私人的 `deploy/compose.env`，權限為 `0600`。包括資料庫
密碼、JWT、API keys、Studio 密碼和 URL。**已存在時會拒絕覆寫**，避免令
已有資料庫的密碼或簽名失效。不要重新生成或遺失這個檔案。

原本根目錄 `.env` 是開發用配置，不會複製進 Docker build。前端只獲得
公開 URL 和 anon key；service-role key、資料庫密碼、SSH 金鑰不進入前端鏡像。
更改公開 URL 或 anon key 後，重新執行 `make rebuild`。

## 初始化或遷移資料：二選一

啟動 Supabase 容器本身不會自動覆蓋、清空或導入應用資料。

**A. 從現有雲端搬資料（正式切換使用此方式）**

先按下一節備份及還原。不要先執行 `make db-init`，亦不要把歷史
`supabase/migrations/` 再套到已還原的資料庫。

**B. 全新測試實例，尚未取得來源備份**

```sh
make db-init
```

此命令只接受沒有應用資料表的新實例，以單一交易套用歷史 migrations 和
其必要的目錄參考資料。會有 reference/sample catalogue 資料，**不包含現有
雲端的真實產品完整資料、用戶、設計或上傳檔案**，亦不會建立預設管理員。
如果日後要從雲端搬資料，請另建空白實例作還原及驗證，再切換網站。

## 現有 Supabase 資料遷移

本節命令需要來源項目的資料庫連線資料及 Supabase CLI。來源網站在最終
導出及切換期間要暫停寫入，避免 roles/schema/data 或檔案來自不同時間點。
請先在新的測試實例排練。官方說明：

- [資料庫及帳號還原](https://supabase.com/docs/guides/self-hosting/restore-from-platform)
- [Storage 檔案搬遷](https://supabase.com/docs/guides/self-hosting/copy-from-platform-s3)

使用來源的 direct 或 session-pooler 連線（不要用 transaction pooler）：

```sh
mkdir -p backups/cloud-export
chmod 700 backups backups/cloud-export
# 在本機輸入來源連線字串，避免把密碼寫進 shell history。
read -r SOURCE_DB_URL
supabase db dump --db-url "$SOURCE_DB_URL" -f backups/cloud-export/roles.sql --role-only
supabase db dump --db-url "$SOURCE_DB_URL" -f backups/cloud-export/schema.sql
supabase db dump --db-url "$SOURCE_DB_URL" -f backups/cloud-export/data.sql --use-copy --data-only
unset SOURCE_DB_URL
chmod 600 backups/cloud-export/*.sql

# 只會還原到沒有應用資料表和帳號的目標實例；任何 SQL 錯誤都整筆回滾。
make db-restore BACKUP_DIR=backups/cloud-export

docker compose --env-file deploy/compose.env exec -T db psql -X -U supabase_admin -d postgres < deploy/verify.sql
```

請對比來源及目標的全部應用表筆數、帳號、RLS policies，以及設計 recipe、
版本 snapshot、模型尺寸校準等關鍵欄位。來源與目標的 Auth/Storage 版本或
extension 有差異時，先處理相容性；不要為了通過還原而直接刪除資料。

**Storage 的實際檔案不在資料庫備份裡。** 使用官方指南的 S3/rclone 方法
另行複製，再以 `rclone check --download`、檔案數量及抽樣下載核對內容。
此項目歷史上使用以下 buckets，請以來源的實際清單為準：

```text
product-models   — 3D 模型
design-uploads  — 私人 Logo 等（保持 private）
product-assets
product-images
design-assets
flipbook-assets
```

不要直接把下載的檔案放入 Docker Storage volume，Storage 需要透過 API/S3
建立正確的內部結構。備份中的 Storage metadata 筆數不能證明檔案已搬妥。
來源 S3 access keys 需在原 Supabase 管理介面產生；目標 S3 key 在
`deploy/compose.env`，endpoint 是 `<網站網址>/storage/v1/s3`。

複製完檔案後，可在**目標資料庫**把舊 Storage URL 前綴改成新網址。此步會
修改 URL 字串（包括 JSON 裡的 URL），保留 UUID、路徑、數值和其他內容；先
做好備份，並審閱結果。這一步不會對原雲端資料庫執行任何操作：

```sh
docker compose --env-file deploy/compose.env exec -T db psql -X -U supabase_admin -d postgres \
  --set=old_url=https://OLD_PROJECT.supabase.co \
  --set=new_url=http://54.179.199.234 < deploy/rewrite-storage-urls.sql
```

再驗證：登入、品牌權限、產品列表、OBJ 模型、尺寸及材質、私人 Logo、草稿
保存、重新載入、歷史版本、圖片和電子目錄。新 JWT key 會令舊 session 失效，
用戶需要重新登入。來源雲端在驗收完成前保留，以便回退。

## 本次公開目錄搬遷（2026-11-01）

已把舊雲端當時可匿名讀取的目錄匯入現有 VPS，包含 60 個產品、45 個分類、
20 個材質、35 個公開表面效果、30 筆產品圖片、23 個尺寸、3 份電子目錄及
18 頁內容，以及可解析的標籤、認證和產品關聯。以唯一代碼對應既有 UUID，
保留 VPS 原有資料；合併後產品總數為 108，表面效果總數為 135。

51 個舊雲端 Storage 檔案已搬到 VPS；另從原始模型壓縮檔補上 12 個 MTL 和
5 個貼圖，共 68 個物件，逐一下載並以 SHA-256 核對。12 個 MO 模型的 OBJ
維持原始 bytes，材質檔放在其原有相對路徑，網站內的舊 Storage URL 已改指 VPS。
已在正式網站逐一驗證 12 個 OBJ 的部件、面數與原始材質，並確認貼圖請求成功；
3 個原始 STL 亦已通過本機匯入、改色和視角操作。STL 本身沒有材質或分層資料。

這次範圍是**可讀的公開目錄**。舊帳號、私人設計及私人檔案仍需完整來源備份。
118 筆可讀關聯因其私人產品無法讀取而暫緩；13 筆尺寸確認的來源帳號 ID
暫存於私人報告，確認狀態、比例及參考尺寸保留，確認人欄位待帳號搬遷後恢復。

匯入前已備份。完整匯出、ID 對應、暫緩清單、匯入 SQL 和核對結果位於本機
`backups/public-migration/`（排除 Git／部署包）；服務器匯入前備份位於
`/opt/linea3d/.deploy/backups/before-public-seed.dump`。本次使用單一交易 upsert，
保留外鍵和唯一約束；一般 `make deploy` 不會重跑匯入。

日後複製明確清單中的公開物件，可在服務器執行：

```sh
make public-assets ASSET_MANIFEST=.deploy/assets.json
```

清單格式為 `{"objects":[{"bucket":"product-models","path":"models/example.obj","url":"https://來源公開檔案網址"}]}`。
也可用工作目錄內的 `localFile` 代替 `url`，並提供 `contentType`。此命令透過
Storage API 寫入，核對 SHA-256，不覆蓋內容不同的既有檔案；結果寫入私人
`.deploy/asset-copy-result.json`。它不會修改產品資料，亦不屬於日常重建流程。

## 功能與服務配置

- 模型上傳可多選一個 OBJ、MTL 和貼圖，或選取整個模型資料夾；子目錄的相對
  路徑會一併解析。原始 OBJ／MTL bytes 保留，顯示用檔案只改寫配套檔案位置。
  「原始材質」保留顏色／透明度／貼圖，部件依 OBJ 的 object/group 或材質分段
  識別，可單獨隱藏、改色。MTL 不會還原 OBJ 沒有匯出的 CAD 圖層；貼圖需要 UV。
- 編輯器選取：滑過部件會顯示藍色輪廓預覽，雙擊部件會選定；雙擊畫布空白處會
  取消部件、圖層或區域的選取，亦會停止區域筆刷，並保留目前視角。重置視角請用
  「重置視角」按鈕。
- STL 一般只有幾何，編輯器將它作為單一部件；可以改色、加字及量度，亦會讀取
  loader 支援的彩色 STL 擴充。正式產品模型在後台上傳及校準後可保存設計；
  視窗內「本機檔」匯入仍是本次工作階段的編輯，橫幅會標示未儲存。
- `LOVABLE_API_KEY`：如需現有 AI 產品圖片生成功能，在 `deploy/compose.env`
  補入原服務的金鑰，再重建 functions 容器。這項不是自動生成的 Supabase key。
- 預設關閉新用戶註冊。已有帳號的密碼登入可用；邀請、找回密碼及郵件需要配置
  `SMTP_*`。需要公開註冊時才調整 `DISABLE_SIGNUP`，並完成郵件設定。
- 只掛載正式的 `generate-product-images` function。`bootstrap-demo-user`
  不會部署；圖片生成亦要求已登入且具有 catalogue-editor 權限。
- 新圖片記錄使用對外 URL，Docker 內部的 `api-gw` 地址不會寫入圖片欄位。
- 私人檔案、產品讀寫及品牌權限仍由原有 Supabase RLS 管理。
- HTTP IP 部署時，建立 UUID 使用安全的 `getRandomValues` 作相容處理；瀏覽器
  剪貼簿等其他要求 secure context 的功能，需待 HTTPS 才可完整使用。

## CMS 初始管理員（Catalogue Editor）

`catalogue_editors` 不能由一般登入帳號自行寫入。首次 CMS Admin 須用 DB／
service role 授權。SQL、Node 腳本與操作說明見：

- [CMS_ADMIN_SETUP.md](CMS_ADMIN_SETUP.md)
- [sql/grant-cms-admin.sql](sql/grant-cms-admin.sql)
- [scripts/grant-cms-admin.mjs](scripts/grant-cms-admin.mjs)

## Studio 與 SSH 金鑰

Studio 只綁定服務器的 `127.0.0.1:8000`，PostgreSQL 和 pooler 不發布對外端口。
在自己的電腦開 SSH tunnel：

```sh
ssh -i deploy/keys/3deditor-key.pem.cer -L 8000:127.0.0.1:8000 ubuntu@54.179.199.234
```

再開啟本機 `http://localhost:8000`，帳密見服務器的 `deploy/compose.env`
（`DASHBOARD_USERNAME`、`DASHBOARD_PASSWORD`）。

用戶提供的金鑰放在本機項目的 `deploy/keys/`，目錄權限 `0700`、金鑰 `0600`。
整個目錄已排除 Git、Docker context 和部署檔案上傳；不需要把私鑰放到服務器。

### SSH 金鑰更新紀錄（2026-11-07）

重新提供的 AWS PEM 與現用 `deploy/keys/3deditor-key.pem.cer` 內容相同，
已確認可解析。WhatsApp 暫存檔權限為 `0644`，測試時另存為 `0600` 的候選檔。
只有候選金鑰成功以 `ubuntu` 登入 `54.179.199.234` 後，才備份並替換正式金鑰；
目前 SSH 仍在初始交換階段被重設，尚未通過登入驗證，因此保留原有正式金鑰。
本機的候選檔及備份同樣留在被 Git／Docker／部署包排除的 `deploy/keys/`。

## HTTPS

`make deploy` 會把公開網址寫進伺服器的 `deploy/compose.env`，並用
`deploy/compose.https.yaml` 啟動 Caddy。Caddy 申請及續期 Let's Encrypt 證書，
佔用主機的 80 和 443。容器裡的 Nginx 不再直接對主機開端口。

## 重啟、更新與備份

部署後可在服務器執行整合檢查。預設只讀；`--write` 會建立兩個獨立測試帳號、
一份測試設計及私人 Logo，驗證登入、版本保存和跨帳號權限，再清除測試資料。
腳本不會輸出密碼或 service key：

```sh
make smoke
make smoke SMOKE_ARGS="--url http://127.0.0.1 --write"
```

如果前端使用其他端口，修改 `--url`。啟用 Caddy HTTPS 後，使用對外的 HTTPS
網址，而非上面的 HTTP 端口。腳本讀取私人的 `deploy/compose.env` 作測試。

```sh
make status
make logs
make rebuild
```

PostgreSQL、Storage、Studio snippets 和密鑰配置使用 project-scoped Docker
named volumes，停止或重建容器後仍保留。保持 `COMPOSE_PROJECT_NAME` 不變；
換名稱會使用另一套空白 volumes。不要在要保留資料時執行 `down -v`、
`docker volume prune` 或上游 reset 腳本。

定期備份資料庫、Storage 檔案、`deploy/compose.env`、`db-config` volume；
備份存到主機以外，並做還原演練。PostgreSQL 17 的備份請用同版或更新的
PostgreSQL 工具。更新 Supabase 時按整套固定版本排練，避免單獨更換某一服務。
