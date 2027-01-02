# OBS Browser Dock Manager

Windows 原生 OBS 外掛原型。目標是在 OBS 內讓 Twitch、YouTube、KICK 監看面板自動靜音並選取最低畫質。使用時只需開啟 OBS，不需要 Node.js、WebSocket 或遠端除錯連接埠。

## Windows x64 安裝

目前限定 OBS 33.0.3、Qt 6.11.1。依照 [OBS Windows 外掛新格式](https://obsproject.com/kb/legacy-plugin-developer-info)，關閉 OBS 後解壓縮 `obs-browser-dock-manager-<版本>-windows-x64.zip`，把整個 `obs-browser-dock-manager` 資料夾複製到下列位置。

| 模式 | 完整 DLL 路徑 |
|---|---|
| 一般安裝 | `C:\ProgramData\obs-studio\plugins\obs-browser-dock-manager\obs-browser-dock-manager.dll` |
| 可攜版 | `<OBS 根目錄>\plugins\obs-browser-dock-manager\obs-browser-dock-manager.dll` |

DLL 直接放在同名資料夾中，JavaScript 已內嵌，不需要 bin/64bit 或額外的 data 目錄。重新啟動 OBS 後檢查「工具 → 瀏覽器面板管理」。要移除時，先關閉 OBS 再移除該外掛資料夾。

若曾手動安裝舊原型，請先將舊的 `dock-manager.dll` 移出外掛搜尋路徑，避免兩個不同名稱的模組同時載入。若要保留偏好，關閉 OBS 後將設定目錄下的 `plugin_config/dock-manager/docks.ini` 複製到 `plugin_config/obs-browser-dock-manager/docks.ini`，請先備份現有設定。

## 設定面板

在 OBS 選擇「工具 → 瀏覽器面板管理」。每個自訂 HTTPS 面板可獨立開啟自動靜音，Twitch、YouTube、KICK 主站面板也能選擇最低畫質。將滑鼠移到面板名稱上可查看設定的主機名稱。

- 第一次使用時，標題與對應平台名稱完全相符的主站面板預設啟用兩項功能，其他面板預設保持原狀。
- 「套用」立即儲存並生效。「確定」儲存後關閉。「取消」放棄尚未套用的變更。
- 設定存於 OBS 外掛設定目錄的 obs-browser-dock-manager/docks.ini，以面板 UUID 和主機名稱識別。儲存後可在同一主機改名，刪除重建面板或更換主機則需重新確認設定。新增的面板若未出現，請先讓 OBS 儲存自訂面板設定並重新啟動。
- 關閉功能時不會主動解除靜音或還原畫質。重新啟用時只對已在播放的元素補套用新開啟的功能。

## 診斷直播切換（0.1.1）

在「工具 → 瀏覽器面板管理」勾選「將監看面板的播放器事件寫入 OBS 日誌」並套用。預設開啟，只記錄已啟用靜音或最低畫質的三個支援平台。即使在另一台電腦開台，也會記錄這台電腦面板內的瀏覽器事件，不需要本機執行串流。

開台前先確認每個平台都有 `event=ready`。記下另一台電腦開始直播的時間，等平台自行切換，先別重新整理。可從「說明 → 日誌檔案」查看目前日誌，搜尋 `[obs-browser-dock-manager]`。一般 Windows 版日誌位於 `%APPDATA%\obs-studio\logs`。只分享必要的診斷行，完整 OBS 日誌可能包含其他來源的私人資訊。

| 欄位或事件 | 判讀 |
|---|---|
| configure / ready | 外掛送出設定 / 網頁腳本已回報。ready 的 value 為開關位元，1 靜音、2 最低畫質、3 兩者。只有 configure 時，無法確認網頁端是否執行。 |
| page / seq / player | 文件識別碼、該文件內的事件序號、媒體元素編號。相同 page 下 player 改變代表不同元素，0 代表頁面事件。 |
| loadstart、emptied、loadedmetadata、play、playing、waiting、pause、ended、error | 主文件的媒體事件。對照開台時間檢查原有播放器有沒有再次發出 playing。腳本注入前的事件無法回溯。 |
| catchup / reset | 補處理已播放的元素 / 本機 OBS 開始串流而清空初始化紀錄。雙機直播可能沒有 reset。 |
| mute、volumechange、skipMute、skipQuality | 套用靜音、音量或靜音狀態改變、略過已處理的元素。muted 是元素靜音狀態，ready 是媒體 readyState。 |
| qualityStart / selected / resize | 開始操作選單 / 點選的解析度記在 value / 當下影片高度記在 height。點選成功不保證實際切換。 |
| noGear、menuOpen、noQuality、noOptions、cancelled、failed | 找不到設定、選單已展開、找不到畫質項目、無可選解析度、操作中止、例外。 |

診斷透過短暫設定並同步還原網頁標題，將固定格式資料傳給 Qt 的 titleChanged。網站的標題觀察器可能看見變更。外掛不寫入原始標題、網址或聊天內容。每面板每分鐘最多 120 筆，limited 表示該時段已達上限。事件序號缺漏也可能是瀏覽器合併通知。診斷只觀察事件，不改變初始化時機，不新增輪詢。停用診斷不會重置播放器。

## 初始化時機

兩項功能共用主文件上的一個 `playing` 事件監聽器。每個面板以兩個 WeakSet 分別記錄已處理靜音及已嘗試選擇畫質的元素。

| 情況 | 行為 |
|---|---|
| 腳本載入時已經播放 | 補處理一次，暫停或尚未就緒的元素等待播放 |
| 新播放器首次播放 | 依設定靜音，影片另可選最低畫質 |
| 同一播放器暫停、緩衝、恢復或手動調整 | 保留手動設定，不再開啟畫質選單 |
| 替換播放器或重新載入文件 | 新元素首次播放時重新初始化 |
| OBS 開始串流 | 清空紀錄並取消舊工作，等待下一次 `playing` |
| OBS 停止串流 | 不修改播放狀態，下次開始串流時才重置 |

開台事件不會辨識平台直播內容。若預告片先恢復播放，可能用掉該元素的初始化機會。若平台沿用同一元素無縫切換、沒有再發出 `playing`，外掛也不會主動重設。

## 可行性與限制

- 在 Windows 10 x64、OBS 33.0.3、Qt 6.11.1、obs-browser 2.27.6 的獨立可攜版測試。外掛透過 Qt 找到有 uuid 的 BrowserDock，確認子元件繼承 QCefWidget 後呼叫 executeJavaScript。未改動 OBS 的瀏覽器來源、音軌或 Windows 混音器。
- 監看面板接受同平台的 HTTPS 主站與 www 網域，其他面板只接受設定的 HTTPS 主機名稱。若在該面板瀏覽同站其他頻道，規則仍會生效。
- 由 OBS 載入完成、設定檔切換、Qt 新增面板及使用者套用設定觸發。相同設定不重複注入。CEF 在主文件載入完成時透過 setStartupScript 套用腳本，已經開啟的文件會立即執行一次。OBS 33 的 Twitch 後台 referrer 設定會一併加入。此介面沒有讀取其他外掛啟動腳本的方法，若其他外掛也寫入同一個面板的啟動腳本，後寫入的可能覆蓋前者。
- 僅處理主文件的 HTML audio/video。開始播放至初始化前可能短暫有聲，Web Audio 與跨來源 iframe 也不在保證範圍。
- 沒有週期性輪詢或常駐 DOM 觀察器。只在選單操作期間短暫監聽 DOM，每步最多等待 1.5 秒，解析度清單出現後再等 180 毫秒。只選數字解析度，排除自動及僅音訊。逾時後不會在同一播放器的緩衝恢復時重試，必要時可重新啟用最低畫質。
- 依賴非穩定的瀏覽器介面和 Qt 元件結構。外掛檢查 OBS 和 Qt 版本，建置時校驗標頭。更換 obs-browser 二進位檔仍需重測。
- [對應的面板介面](https://github.com/obsproject/obs-browser/blob/08a0ada1d77b7003735823ff07cf1be1fb427ac1/panel/browser-panel.hpp)只有腳本執行等方法。原生右鍵靜音由 [CEF 用戶端](https://github.com/obsproject/obs-browser/blob/08a0ada1d77b7003735823ff07cf1be1fb427ac1/panel/browser-panel-client.cpp) 實作。若要求從第一個取樣起完全無聲，需要另外驗證更早的靜音控制。

## 建置

使用 Visual Studio 2022 的 C++ 工具、Windows SDK、CMake 3.30 和 PowerShell 7。此機驗證使用 OBS 33.0.1 開發檔搭配 OBS 33.0.3 執行環境。ObsSdk 需包含 include/obs-module.h、include/obsconfig.h、lib/obs.lib 與 lib/obs-frontend-api.lib。SimdeInclude 指向含 simde 目錄的上層目錄。

```powershell
./build.ps1 -ObsSdk $sdk -QtRoot $qt -SimdeInclude $include
node tests/scope.cjs
node tests/settings.cjs
node tests/events.cjs
node tests/diagnostics.cjs
```

可用 -CMake 指定 cmake.exe。未提供 -PanelInclude 時會從 OBS GitHub 下載鎖定版本的標頭並以 SHA-256 比對。一般版會執行 CMake install，將外掛暫存於 `build/lab-OFF/plugins/obs-browser-dock-manager/` 並產生 `release/obs-browser-dock-manager-<版本>-windows-x64.zip`。名稱和版本取自 buildspec.json。執行 `./tests/package.ps1` 檢查 ZIP 結構與 DLL。建置不會安裝到系統。

## 隔離整合測試

在啟用 DOCK_TEST_STREAM=1 的完整測試結束後，執行 `node tests/check-log.cjs "<該次可攜版 OBS 日誌路徑>"` 可檢查三個模擬頁的事件序號、播放器替換、開台重置和解析度。

模擬頁會在同一播放器取消靜音、切回 720p 並暫停後繼續，確認選單只開啟一次。另可讓測試伺服器和測試版 OBS 同時繼承 DOCK_TEST_STREAM=1，第 13 秒直接呼叫外掛的串流開始事件處理函式，不發起直播。驗證重置當下仍保持手動設定，再次播放時才重新初始化一次。

若要加測設定視窗，讓下方測試伺服器及測試版 OBS 都繼承環境變數 DOCK_TEST_SETTINGS=1。此模式採用暫存設定。第 16 秒會自動開啟設定視窗，對 Control 套用靜音，再取消尚未儲存的反向操作。測試結束前須觀察到 Control 維持 720p 並轉為靜音。下表記錄操作設定前的狀態。

1. 使用相同建置指令加上 -Lab。把 `build/lab-ON/plugins/obs-browser-dock-manager` 整個資料夾複製到獨立測試版 OBS 根目錄下的 `plugins`。測試版不產生發行 ZIP。測試版會顯示三個目標面板並只允許本機測試網域。
2. 在測試版建立並顯示四個自訂面板，標題依序為 Twitch、YouTube、KICK、Control。網址為 http://127.0.0.1:49377/ 加上對應標題。關閉測試版以保留版面。
3. 從 repo 執行 node tests/server.cjs，立即以 --portable --multi 啟動測試版 OBS。測試伺服器只監聽本機，30 秒後輸出結果並結束。測試版若繼承 DOCK_TEST_AUTOCLOSE=1，會在載入後 22 秒嘗試關閉。一般版沒有自動關閉邏輯。
4. 模擬頁使用 canvas.captureStream 建立動態影片，分別測試初次載入、換播放器和重新整理。此測試檢查 muted 屬性和 videoHeight，沒有錄音或測試實際音壓。

| 模擬頁 | 初次載入後 | 換播放器後 | 重新整理後 |
|---|---|---|---|
| Twitch | 靜音 360p | 靜音 360p | 靜音 360p |
| YouTube | 靜音 144p | 靜音 144p | 靜音 144p |
| KICK | 靜音 160p | 靜音 160p | 靜音 160p |
| Control | 未靜音 720p | 未靜音 720p | 未靜音 720p |

上述結果來自測試版 DLL 搭配模擬頁。先前在真實網站對剪輯、影片與回放的驗證使用 CDP。一般版 DLL 還要在真實直播驗證，尤其是 KICK 控制列能否只用合成滑鼠事件喚出、Twitch 直播選單是否與剪輯相同、頻道離線轉直播，以及開場漏音。
