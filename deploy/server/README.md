## Catalogue upgrade through order sign-off

Run the release from a full checkout. The first migration requires a reviewed display manifest. Only for a manifest approved for public House products, set `WINC_LINK_HOUSE_SHA256` to the reviewed display SHA-256 for both `bash deploy.sh check` and `bash deploy.sh`, then unset it. This is the index digest from the site configuration, not the private archive digest. The dry run rehearses the same SQL as activation. An empty catalogue stops deployment. Existing brand assignments must never be converted to House. Subsequent CMS uploads use the normal product publication flow.

# WIN-CYC 伺服器部署手冊

客戶 IT 在已完成設定的 Linux 主機上，進入已核准版本的原始碼目錄，執行一次以下指令。可用既有 SSH 或主機終端機。毋須提供 AWS 權限給開發團隊，亦毋須 GitHub Actions。

```bash
bash deploy.sh
```

腳本部署所在目錄的版本，不會自行切換分支或下載最新程式。請先核實提交 SHA。成功時結束碼為 0，並顯示 `Deployment verified`。單機替換容器時可能短暫中斷，請安排維護時段並暫停上載及設計編輯。

## 首次接收 78 款 artwork

先安排完整備份、維護時段和核准版本。使用伺服器現有的登入及 Docker 權限，毋須把 AWS 密碼、SSH 私鑰或存取金鑰交給開發團隊。主機需可連接私人下載來源。無須下載原檔至個人電腦。只在受控的非公開目錄操作。原始碼與私人資料分開傳送。

| 次序 | 由客戶 IT 在目標主機執行 | 說明 |
|---|---|---|
| 1 | `bash deploy.sh detect` | 確認站點、容量及資料庫狀態。若同機有多站，先設定 `export WINC_PROJECT=實際專案名稱` 再執行 |
| 2 | `bash prepare-site.sh worker` | 只在沒有 Worker 及憑證的相容 HS256 站點，由獲授權 IT 核對站名後執行。憑證限 converter，一年到期 |
| 3 | `bash migrate-artwork.sh` | 首次輸入經獨立渠道核實的 SHA-256 和短效私人 HTTPS 連結，工具會隱藏連結並拒絕重導。若已有伺服器端檔案，改用 `bash migrate-artwork.sh stage --file /private/transfer.tar` |
| 4 | `bash deploy.sh` | 套用 SQL、切換服務、公開已核准的展示幾何。若舊產品仍上架，維持維護模式直至驗收 |
| 5 | `bash prepare-site.sh operator` | 只在未有 3D 素材庫操作員時，輸入已獲批准的現有 CMS 編輯員 UUID。此步授予私人存取，工具不自行選人 |
| 6 | `bash migrate-artwork.sh apply` | 核對私人資料，新增缺少物件、讀回及比對內容，匯入 3D 素材庫及 68 筆歷史記錄，不重排轉檔工作。遇到不同素材庫、零位或多位操作員時停止並由 IT 核對 |
| 7 | `bash cleanup-legacy.sh` | 預設只盤點，查看站點 .winc-release/legacy.json。人工驗收設計可重開、權限及公開圖鑑，才解除維護 |

以後程式更新只執行 `bash deploy.sh`。自動偵測使用 Compose 標籤及現有前端公開網址。若資料庫只有部分新表，或九張新表已存在但無完整遷移記錄，先停下交由 DBA 覆核。指定 WINC_SITE 或 deploy.local.json 會優先於自動偵測，detect 本身始終檢查執行中的環境。

### 私人移交及重試

- 來源管理員在已核准的 wincyc1 使用 `bash migrate-artwork.sh rehearse` 試跑。正式交付才用 `bash migrate-artwork.sh export`，於 .winc-release/transfer.tar 產生未加密的敏感檔案。只可存於加密私人磁碟及已核准的私人傳輸服務。手動發出短效下載連結，另行交付校驗值。勿放入 Git、網站目錄或日誌。收妥後撤銷連結，按保留政策處理傳輸副本。
- 此版本限指定的 78 份相異模型、3D 素材庫、68 筆無產品連結的 intake 及 228 個展示分塊。沒有搬遷來源用戶、客戶設計、原始供應商 ZIP、獨立附件或將來新增的 CMS 版本。保留工廠完整交付包。如有其他資料需另行核對。
- 預留至少 10 GiB 暫存空間及額外建置空間。永久保護及備份目標 .winc-release/artwork。10 份獨立原檔留在 originals，只有 display 進入前端。私有目錄不能映射為公開網站或交給一般用戶。重試使用 `bash migrate-artwork.sh verify` 核對已接收的整包，再重跑 apply。若中斷，已成功加入的私人物件會保留，不會覆蓋其他模型。
- 清理只處理 MO01–09、MO12–14、SEED-BTN-001 名下符合指定路徑的 product-models 及 product-assets。先以 `bash cleanup-legacy.sh rehearse` 測試。經批准後可用 `bash cleanup-legacy.sh unlist` 隱藏未受保護產品。再盤點一次。已連結檔、受保護款式及其他位置交由 [遷移計劃](../artwork-cutover.md) 獨立處理。
- 僅在備份已驗證、停止全部寫入、排除外部引用及取得清單批准後，才可執行 `bash cleanup-legacy.sh purge`。依提示輸入操作名稱及審批雜湊。每次刪除前重查引用、物件版本與內容。失敗時停止並重新盤點，已完成的刪除不會回滾。工具不清理 S3 歷史版本、CDN、其他站點、備份或本機硬碟。

## 兼容條件及手動設定

1. 確認沿用本專案單機 Docker Compose、自管 Supabase、PostgreSQL 及同域 HTTPS。需要 Bash、Python 3.9+、Docker BuildKit、支援 `up --wait` 的 Compose、Docker 操作權及可寫的站點目錄。建置需要連接 npm、Docker 及 Alpine 套件來源。站點至少預留 4 GiB 可用空間，另核對 Docker 儲存空間與記憶體。若採用 ECS、外部 RDS 或其他架構，須先調整及測試。
2. 準備完整資料庫、儲存物件及主機設定備份，確認可還原。以獨立目錄放置乾淨的發版原始碼。保留原有運行目錄、`deploy/compose.env` 及 `compose.yaml`。後者需以兩格縮排定義 frontend，下一行以四格縮排指定 image。容器名稱須符合 PROJECT-frontend-1、PROJECT-db-1。資料庫容器須允許本機 supabase_admin 執行 psql 與 pg_dump。
3. 在運行目錄的受限目錄 `.artwork-queue` 放置由本站簽發的 `worker.jwt`，只授予 winc_converter，容器 node 使用者須能讀取。由 IT 管理到期和輪替，換檔後需重建 Worker 掛載。不要複製測試站憑證或執行寫死測試站名稱的 start-worker.sh。確認 PROJECT_default 網絡可連接 rest:3000 及 storage:5000，現有 PROJECT-artwork 須為相同啟動規格的獨立容器。
4. 使用已接收的展示包，或另按[遷移計劃](../artwork-cutover.md)準備公開展示包。如未使用接收工具，現有前端必須已提供核准的 /display/index.json 和對應 .gz，從獨立核准清單取得 SHA-256。舊站若尚未有這批展示檔，先在隔離測試站完成展示包部署。私人原檔、工廠資料及客戶設計不能放入原始碼或展示包。舊檔清理另行審批。
5. 如需覆蓋自動偵測，從 [site.example.json](site.example.json) 複製到發版目錄根部 deploy.local.json，或在主機環境設定 WINC_SITE 指向站外設定檔絕對路徑。填入 runtime 運行目錄絕對路徑、project 現有 Compose 名稱、url 同域 HTTPS 網址（末尾無斜線）及 display_sha256。不要提交本機設定。
6. DBA 核對 [migration.py](migration.py) 的七份 SQL。已逐份確認一致才用 existing，首次會登記既有版本，腳本只檢查部分結構和權限。已有本系統基礎表但七份全未執行才用 pre-artwork。部分執行、空白資料庫或結構有差異均須先調查。未來新增向後兼容的遷移只附加至 FILES，勿修改 BASELINE 或已登記檔案。

## 部署及驗收

| 指令 | 用途 |
| --- | --- |
| `bash deploy.sh check` | 核對站點、展示清單、可用空間，於交易內試跑 SQL 並撤銷 |
| `bash deploy.sh` | 自動試跑、建置、核對 78 款圖鑑及 780 張縮圖是否存在、快照、遷移、切換前端與 Worker、驗收 |
| `bash deploy.sh verify` | 對正在運行的版本重做健康檢查，不切換版本 |
| `bash deploy.sh rollback` | 復原未完成的切換，或回到上一次保存的前端與 Worker 映像 |

驗收會比對網站首頁與容器、CMS 及 Editor 路由、展示清單、登入服務、公開圖鑑 API、匿名私人資料存取限制與資料庫權限。新版 Worker 健康檢查要求成功向佇列認證輪詢。舊版若無健康檢查，只確認容器運行。部署另比對設計、版本及私人物件名稱指紋。發版後仍須由 CMS 管理員抽查登入與實際操作。每款模型的視覺驗收、私人檔案逐位元核對及上載測試另行安排。

## 發生錯誤時

- SQL 交易失敗會撤銷未提交的變更。完成提交後保留相容結構與 winc_deploy.history，不會以舊備份覆蓋新設計。運行目錄 .winc-release/schema.dump 只含結構，完整資料復原須由 DBA 執行。
- 切換或驗收失敗時腳本會嘗試自動復原並以非零結束。先查日誌及服務狀態，若已復原，切勿再次回滾。若仍有 pending.json，排除故障、確認佇列空閒後執行 rollback，再執行 verify。原站未有 Worker 時回滾會移除新 Worker，此時只核對原站服務。
- 保留 .winc-release、舊映像和部署日誌。若佇列忙碌、有人修改設計或核對失敗，先釐清原因。不要清空佇列、重設資料庫或刪除映像。若要重新上線，從已核准的修正版本再執行部署。

### Sales inbox activation (P16)

The cumulative SQL plan installs the inbox with no sales staff. Grant only to approved existing catalogue editors using a trusted SQL session. Replace the UUID and display name, and enable approval only when authorized.

```sql
insert into public.sales_staff(user_id,label,can_approve)
select user_id,'Sales desk',false from public.catalogue_editors
where user_id = '<approved-auth-user-uuid>'::uuid;
```

Verify one inserted row. A designated approver needs can_approve=true. Removing the sales_staff row revokes sales access and unassigns that person's cases. Check /admin/enquiries with both authorized and unauthorized accounts. Contact intake and portal replies persist even without email.

Optional notifications require a separately configured trusted scheduled job. Run `python3 deploy/server/sales-mail.py` every minute with psql available. Use a protected environment with PGHOST, PGPORT, PGDATABASE (database name), PGUSER and PGPASSFILE. Use a restricted database identity with schema usage, SELECT on sales_notifications, sales_events(id,case_id), sales_cases(id,buyer,ref), auth.users(id,email,email_confirmed_at), UPDATE on sales_notifications and matching RLS policies for that identity. Never grant these privileges to public API roles. Set SALES_ORIGIN (HTTPS site origin), SALES_FROM, SALES_TO (one monitored sales mailbox), SALES_SMTP_HOST, SALES_SMTP_PORT (default 587), and optionally SALES_SMTP_USER and SALES_SMTP_PASSWORD. Remote SMTP requires STARTTLS. Loopback 127.0.0.1 is for a trusted local relay. No credentials in the repo.

The job processes at most 50 notifications per invocation. A successful SMTP handoff does not guarantee inbox delivery. Notification links require login. Customer messages go to the sales mailbox as reference-only notices. Replies and quotations notify verified members only. Guests must keep the private receipt link. Do not log or forward it. Alert on nonzero job exit and monitor overdue or exhausted events (delivered is null and attempts >= 8). After correcting delivery issues, requeue only confirmed failures by resetting attempts to 0 and due to now() for the affected event IDs. A crash after SMTP acceptance may cause duplicate notification. Before release, verify the mailbox, rate limits at the proxy, and customer retention policy. Disabling the scheduler does not erase cases.
