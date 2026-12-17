# WIN-CYC 伺服器部署手冊

客戶 IT 在已完成設定的 Linux 主機上，進入已核准版本的原始碼目錄，執行一次以下指令。可用既有 SSH 或主機終端機。毋須提供 AWS 權限給開發團隊，亦毋須 GitHub Actions。

```bash
bash deploy.sh
```

腳本部署所在目錄的版本，不會自行切換分支或下載最新程式。請先核實提交 SHA。成功時結束碼為 0，並顯示 `Deployment verified`。單機替換容器時可能短暫中斷，請安排維護時段並暫停上載及設計編輯。

## 首次設定及每次發版前的準備

1. 確認沿用本專案單機 Docker Compose、自管 Supabase、PostgreSQL 及同域 HTTPS。需要 Bash、Python 3.9+、Docker BuildKit、支援 `up --wait` 的 Compose、Docker 操作權及可寫的站點目錄。建置需要連接 npm、Docker 及 Alpine 套件來源。站點至少預留 4 GiB 可用空間，另核對 Docker 儲存空間與記憶體。若採用 ECS、外部 RDS 或其他架構，須先調整及測試。
2. 準備完整資料庫、儲存物件及主機設定備份，確認可還原。以獨立目錄放置乾淨的發版原始碼。保留原有運行目錄、`deploy/compose.env` 及 `compose.yaml`。後者需以兩格縮排定義 frontend，下一行以四格縮排指定 image。容器名稱須符合 PROJECT-frontend-1、PROJECT-db-1。資料庫容器須允許本機 supabase_admin 執行 psql 與 pg_dump。
3. 在運行目錄的受限目錄 `.artwork-queue` 放置由本站簽發的 `worker.jwt`，只授予 winc_converter，容器 node 使用者須能讀取。由 IT 管理到期和輪替，換檔後需重建 Worker 掛載。不要複製測試站憑證或執行寫死測試站名稱的 start-worker.sh。確認 PROJECT_default 網絡可連接 rest:3000 及 storage:5000，現有 PROJECT-artwork 須為相同啟動規格的獨立容器。
4. 另按[遷移計劃](../artwork-cutover.md)準備公開展示包。現有前端必須已提供核准的 /display/index.json 和對應 .gz，從獨立核准清單取得 SHA-256。舊站若尚未有這批展示檔，先在隔離測試站完成展示包部署。私人原檔、工廠資料及客戶設計不能放入原始碼或展示包。舊檔清理另行審批。
5. 從 [site.example.json](site.example.json) 複製到發版目錄根部 deploy.local.json，或在主機環境設定 WINC_SITE 指向站外設定檔絕對路徑。填入 runtime 運行目錄絕對路徑、project 現有 Compose 名稱、url 同域 HTTPS 網址（末尾無斜線）及 display_sha256。不要提交本機設定。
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
