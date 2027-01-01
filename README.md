# OBS Browser Dock Manager

Windows 原生 OBS 外掛原型。目標是在 OBS 內讓 Twitch、YouTube、KICK 監看面板自動靜音並選取最低畫質。使用時只需開啟 OBS，不需要 Node.js、WebSocket 或遠端除錯連接埠。尚未安裝到日常使用的 OBS。

## 可行性與限制

- 在 Windows 10 x64、OBS 33.0.3、Qt 6.11.1、obs-browser 2.27.6 的獨立可攜版測試。外掛透過 Qt 找到有 uuid 的 BrowserDock，確認子元件繼承 QCefWidget 後呼叫 executeJavaScript。未改動 OBS 的瀏覽器來源、音軌或 Windows 混音器。
- 只接受面板標題 Twitch、YouTube、KICK，區分大小寫。頁面必須是對應的 HTTPS 主站或 www 網域。這是標題與網域比對，未綁定個別頻道。若在該面板瀏覽同站其他頻道，規則仍會生效。
- 以每秒檢查補上重新載入後的腳本。未覆蓋既有面板的 startup script。啟動到首次注入可能短暫有聲，測試中確實觀察到 muted 初值為 false。只處理主文件的 HTML audio/video，無法保證 Web Audio、跨來源 iframe 或 Chromium 整個分頁都靜音。
- 播放時透過選單選擇最小數字解析度，排除自動和僅音訊。若無法找到選項，約 15 秒後再試。播放器控制列可能短暫顯示。網站可能記住畫質偏好。廣告、語系和播放器版面更新皆可能影響結果。
- 依賴非穩定的瀏覽器介面和 Qt 元件結構。外掛檢查 OBS 和 Qt 版本，建置時校驗標頭。更換 obs-browser 二進位檔仍需重測。尚無設定介面。
- [對應的面板介面](https://github.com/obsproject/obs-browser/blob/08a0ada1d77b7003735823ff07cf1be1fb427ac1/panel/browser-panel.hpp)只有腳本執行等方法。原生右鍵靜音由 [CEF 用戶端](https://github.com/obsproject/obs-browser/blob/08a0ada1d77b7003735823ff07cf1be1fb427ac1/panel/browser-panel-client.cpp) 實作。若要求從第一個取樣起完全無聲，需要另外驗證更早的靜音控制。

## 建置

使用 Visual Studio 2022 的 C++ 工具、Windows SDK、CMake 3.30 和 PowerShell 7。此機驗證使用 OBS 33.0.1 開發檔搭配 OBS 33.0.3 執行環境。ObsSdk 需包含 include/obs-module.h、include/obsconfig.h、lib/obs.lib 與 lib/obs-frontend-api.lib。SimdeInclude 指向含 simde 目錄的上層目錄。

```powershell
./build.ps1 -ObsSdk $sdk -QtRoot $qt -SimdeInclude $include
node tests/scope.cjs
```

可用 -CMake 指定 cmake.exe。未提供 -PanelInclude 時會從 OBS GitHub 下載鎖定版本的標頭並以 SHA-256 比對。一般版輸出為 build/lab-OFF/Release/dock-manager.dll。請先在獨立的可攜版 OBS 測試，將 DLL 放到其 obs-plugins/64bit，關閉 OBS 後移除該 DLL 即可停用。

## 隔離整合測試

1. 使用相同建置指令加上 -Lab。只把 build/lab-ON/Release/dock-manager.dll 放入獨立測試版 OBS 的 obs-plugins/64bit。測試版會顯示三個目標面板並只允許本機測試網域。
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
