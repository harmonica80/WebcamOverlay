# 交接說明：v0.2.45 → v0.3.2（Claude 修改）

這份文件寫給之後接手維護本專案的 AI 助理（ChatGPT／Codex）或開發者，說明 Claude 在 2026-11-11 做了哪些修改、為什麼這樣改，以及哪些地方不要改回去。

- 基準版本：GitHub `main` 的 v0.2.45（commit `7852af3`）。v0.2.45 與本機 v0.2.44 的程式碼相同，只差 README、CI 與檔案結尾換行。
- 新版本：v0.3.2，分支 `release/v0.3.2`，合併後發布為 GitHub Release `v0.3.2`。
- 本機的「Claude 改版」資料夾是這次修改的工作副本；在原專案資料夾執行 `git pull` 取得 v0.3.2 後，就可以刪除該資料夾。

## 一、主要改變

1. **新增「影片去背（RVM）」並設為預設**：Robust Video Matting，循環網路跨影格保留狀態，並用預測的前景色去除邊緣背景色殘留。
2. **MediaPipe 換成 Tasks Vision**：品質模式優先使用 selfie multiclass（人物 = 1 − 背景機率），快速模式使用橫式 selfie 模型。
3. **去背流程重寫**：所有模式改由 GPU（WebGL2）做邊緣感知放大、輪廓控制與動作感知防閃爍；PP-MattingV2 改為等比例 letterbox 輸入。
4. **瘦身**：PP-MattingV2 改用 FP16（36 MB → 18 MB）、裝飾圖 PNG → WebP（6.3 MB → 1 MB）、移除舊版 MediaPipe 與重複打包的 node_modules、Electron 語系只保留 zh-TW 與 en-US。
5. **主程序修正**：交換來源、設定寫檔、IPC 發送者檢查、外部連結處理。
6. **授權改為 GPL-3.0**：因內含 GPL-3.0 的 RVM 模型。內建圖片素材維持 CC BY-NC-SA 4.0。

## 二、逐檔修改清單

### 新增檔案

| 檔案 | 用途 |
|---|---|
| `src/matte-engines.js` | 三種推論引擎：`RVMMatting`、`PPMatting`、`TasksSegmenter`，提供 `infer(frameCanvas)`，回傳低解析度遮罩（RVM 另含前景色）；`outputStats()` 檢查輸出是否含無效數值 |
| `src/matte-gpu.js` | `GpuMatte`（WebGL2：聯合雙邊放大 → 輪廓／柔和 → 動作感知時間平滑 → RVM 前景色合成）與 `CpuMatte`（無 WebGL2 時使用 `MatteRefiner` 的備援） |
| `src/vendor/rvm/rvm_mobilenetv3_webgpu.onnx`、`LICENSE` | 修補過的 RVM FP32 模型與 GPL-3.0 授權全文（見第三節） |
| `src/vendor/ppmatting/ppmattingv2_fp16.onnx` | PP-MattingV2 FP16（輸入輸出維持 FP32；先移除 Resize 空的 roi／scales 輸入再轉換） |
| `src/vendor/mediapipe/selfie_segmentation*.tflite` | 原有 selfie 模型，權重未改，只加入 Tasks API 需要的 metadata（mean 0、std 255） |
| `src/vendor/mediapipe/vision_bundle.js`、`wasm/vision_wasm_internal.*` | MediaPipe Tasks Vision 1.2.2（由 `scripts/sync-vendor.js` 從 node_modules 複製，只保留 SIMD 版） |
| `scripts/sync-vendor.js` | 取代 `sync-onnx-runtime.js`：複製 ONNX Runtime 與 MediaPipe Tasks 執行檔 |
| `scripts/fetch-models.js` | 下載 `selfie_multiclass_256x256.tflite` 並核對 SHA-256（`npm install` 時失敗只警告；`build:portable` 時失敗會中止） |
| `scripts/patch-rvm-model.py` | 修補 RVM 模型，避開 ONNX Runtime WebGPU 卷積錯誤 |
| `scripts/verify-matting-electron.js` | 以合成攝影機實際執行所有去背模式與回退；`WEBCAM_QA_CPU=1` 允許 CPU 推論，`WEBCAM_QA_SOFTWARE_WEBGPU=1` 使用 SwiftShader 模擬 WebGPU |
| `scripts/test-main-helpers.js` | 測試交換來源、原子寫檔、模型輸出檢查 |
| `LICENSE`、`THIRD_PARTY_NOTICES.md`、`CHANGELOG.md` | GPL-3.0 全文、第三方授權與模型修改紀錄、版本紀錄（README 的舊版說明移到這裡） |
| `.github/workflows/release.yml` | main 出現尚未發布的 package.json 版本（且有 `release-notes-v<版本>.md`）時，在 Windows 建置 EXE、產生 SHA256SUMS.txt，並建立標籤與 GitHub Release；也可推送 `v*` 標籤或手動執行 |
| `release-notes-v0.3.2.md` | v0.3.2 發布說明（第一行為標題） |
| `docs/matting-v0.3.0.md`、`docs/matting-v0.3.0-qa.png` | 去背流程說明與驗證結果圖 |
| `src/assets/decorations/*-v041.webp` | 取代同名 PNG |

### 修改檔案

| 檔案 | 修改內容 |
|---|---|
| `src/overlay.js` | 去背改用引擎與 compositor；模式回退鏈 `rvm/advanced → quality → fast`；每個視窗只保留一個模型（`releaseEngines`）；每次推論擷取一張影格快照（`captureFrame`，長邊 ≤ 1280）；合成改為「前景 → destination-over 背景」；透過 `desktop.reportMatting` 回報診斷；修正 `applyOptions` 中不會成立的 `virtualType` 判斷 |
| `src/overlay.html` | 改載入 `vendor/mediapipe/vision_bundle.js`、`matte-engines.js`、`matte-gpu.js`；移除舊 MediaPipe 與 `pp-matting.js` |
| `src/main.js` | `swapSources()` 合併三處交換邏輯，解析度跟著攝影機交換；`refreshOverlays` 改用 `scheduleSave`；`writeFileAtomic` 先寫 `.tmp` 再改名；快取 `configPath()`；`sendToOverlays` 略過已銷毀的視窗；設定類 IPC 檢查發送者（`isSettings`／`isControlWindow`／`isOverlay`）；`web-contents-created` 統一處理外部連結並阻擋非 file:// 導覽；新增 `overlay-matting` 診斷紀錄；預設 `matteQuality: 'rvm'` |
| `src/preload.js` | 新增 `reportMatting` |
| `src/settings.html` / `src/settings.js` | 去背模式新增「影片去背（RVM，建議）」並設為預設；邊緣滑桿在所有模式都可調；說明文字更新；授權說明改為 GPL-3.0＋圖片 CC BY-NC-SA |
| `src/decoration-scenes.js`、`scripts/verify-decoration-portable.js` | 裝飾圖副檔名 `.png` → `.webp` |
| `package.json` / `package-lock.json` | 版本 0.3.2；授權 `GPL-3.0-only`；移除 `@mediapipe/selfie_segmentation`（原本放在 dependencies 會被重複打包），改用 devDependencies 的 `@mediapipe/tasks-vision` 1.2.2；`postinstall` 執行 sync-vendor 與 fetch-models；`npm test`；打包設定 `electronLanguages`、`compression: maximum`，排除 SVG 與未使用的 RVM 模型 |
| `scripts/test-source-lifecycle.js` | 舊 PP／MediaPipe 測試改寫為引擎 API（過期結果丟棄、回退、模式切換、隱藏重開） |
| `scripts/test-decoration.js` | PNG 檔頭檢查改為 WebP（VP8X）；mock 加入 `sendToOverlays` |
| `scripts/test-settings-persistence.js` | mock 加入 `renameSync` |
| `.github/workflows/checks.yml` | 測試改用 `npm test`；artifact 名稱不再寫死版本 |
| `.gitignore` | `release/` 整個忽略；忽略 multiclass 模型與 QA 暫存檔 |
| `release/*.exe`（0.2.11–0.2.27） | 從版本控制移除（2026-11-14），避免每次下載專案都多 408 MB；檔案仍保留在 git 歷史中，新版請使用 GitHub Releases |
| `README.md`、`development-environment.md` | 新版說明、建置步驟、模型來源表 |

### 刪除檔案

`src/pp-matting.js`、`src/vendor/selfie_segmentation/`（舊版 MediaPipe）、`src/vendor/ppmatting/ppmattingv2.onnx`（改用 FP16）、`src/assets/decorations/*.png`、`scripts/sync-onnx-runtime.js`、`scripts/verify-advanced-electron.js`、`scripts/verify-matte-electron.js`（由 `verify-matting-electron.js` 取代）。

## 三、不要改回去的地方

1. **RVM 必須使用 `rvm_mobilenetv3_webgpu.onnx`**。ONNX Runtime Web 1.24.3 的 WebGPU 卷積在輸入 171 個通道時算錯（172 個通道完全正確），RVM 解碼器剛好有這一層，導致人物幾乎全透明（v0.3.0、v0.3.1 實機都發生）。FP16 與 FP32 都會發生，CPU 正常。`scripts/patch-rvm-model.py` 會把通道數不是 4 的倍數的卷積補上 0，結果與原模型相同（最大差 1.2e-6）。換用官方 RVM 檔案或升級 ONNX Runtime 時，請重新執行修補，並用 `WEBCAM_QA_SOFTWARE_WEBGPU=1` 驗證。
2. **不要用官方 FP16 版 RVM**：它同樣有上述問題，而且需要顯示卡支援 shader-f16。
3. **PP-MattingV2 FP16 需要 shader-f16**（`createSession(..., needsF16 = true)`）；RVM FP32 不需要。
4. **只能保留 GPL-3.0**：只要內含 RVM，整個程式就必須維持 GPL-3.0 相容授權，並在散布 EXE 時提供原始碼。

## 四、建置與測試

```powershell
npm.cmd install            # postinstall：複製執行檔、下載 multiclass 模型
npm.cmd test               # 41 項回歸測試
npx electron scripts/verify-matting-electron.js   # 實際執行所有去背模式（輸出到 release/matte-qa）
npm.cmd run build:portable
```

發布新版：更新 `package.json` 版本、新增 `release-notes-v<版本>.md`，合併到 main 後，`release.yml` 會自動建置並發布（已存在的版本會略過）。

## 五、已知限制與後續可做

- 兩個攝影機視窗各自載入一份模型，GPU 記憶體用量加倍；要共用模型需要調整架構（例如改用隱藏的推論視窗）。
- multiclass 模型尚未在實機上測試；v0.3.2 的 RVM 修正是在 SwiftShader 模擬 WebGPU 上驗證（與 CPU 結果一致），RTX 3060／Intel Iris Xe 的實際畫面與速度仍需確認。
- `verify-matting-electron.js` 偶爾卡在「正在連接 fixture」，是測試用合成攝影機的問題，重跑即可。
- RVM 推論太慢時會自動把輸入長邊從 960 降到 640（`adapt()`）。

## 六、v0.3.3 測試版：特效與 AR（2026-12-03，分支 `feature/effects-ar`）

| 檔案 | 內容 |
|---|---|
| `src/effects.js`（新增） | `EffectsLayer`：在攝影機畫面上方的透明 canvas 繪製雨、雪、閃電、烏鴉、舊電影刮痕；黑白與舊電影的調色用 CSS filter（`filterFor()`），因此任何背景模式都適用。含淡入淡出與到期自動停止 |
| `src/ar.js`（新增） | `FaceTracker`（YuNet，ONNX Runtime 的 WASM/CPU 執行，避免與 RVM 搶 GPU；每 80 ms 偵測一次並平滑）與 `ARLayer`（物件依眼睛連線角度旋轉；大頭公仔把頭部區域以下巴為基準放大，邊緣用橢圓漸層融合；去背時改用去背後的畫面） |
| `src/vendor/yunet/` | YuNet 模型（輸入輸出改為可變尺寸，權重未改）與 MIT 授權 |
| `src/matte-engines.js` | 新增 `configureOrt()`、`exclusive()`：同一視窗的 ONNX Runtime 呼叫排隊執行（WebGPU 版以 asyncify 執行 WASM，兩個 session 同時 run 可能衝突） |
| `src/overlay.html` / `overlay.js` / `overlay.css` | 新增 `arLayer`、`effectsLayer` 兩層 canvas；鏡像與影像調整同時套用到這兩層；接收 `effects-command`；隱藏時停止 |
| `src/main.js` | `sanitizeEffectsCommand`、`dispatchEffects`（只送到目前顯示所選攝影機的視窗；沒有視窗時回報提示）、`toggleEffects`（快速鍵 `effects`，預設 Ctrl+Alt+E）、`effects-state` 回報剩餘時間給設定視窗 |
| `src/preload.js` | `sendEffectsCommand`、`getEffectsState`、`onEffectsCommand`、`onEffectsState` |
| `src/settings.html` / `settings-extra.css` | 來源區塊改為三步驟版面；新增「攝影機特效」「AR 效果」區塊；快速鍵新增「套用／停止特效」 |
| `src/effects-settings.js`（新增） | 兩個新區塊的選擇、套用、停止與倒數顯示 |
| `scripts/verify-effects-electron.js`（新增） | 以照片當攝影機，實際套用每種特效與 AR 組合並截圖到 `release/effects-qa`；`--matte` 另測去背＋大頭 |
| `scripts/test-*.js` | 新增特效指令路由、清理、快速鍵與視窗隱藏時停止的測試（共 45 項） |

注意：特效與 AR 只在本次執行有效，不寫入 `settings.json`。測試版 EXE 由 Claude 的 Linux 環境建置，未含 selfie multiclass 模型（品質模式改用一般人像模型）。

## 七、v0.3.4：點一下立即套用、特效與 AR 小視窗（2026-12-03，分支 `feature/effects-ar`）

設計稿：使用者確認的模擬圖（4A、4B、5A、5B）。行為改變重點：**main 是唯一的狀態來源**，設定視窗與小視窗只送「切換某一項」，main 把每個攝影機視窗該顯示的清單（含剩餘毫秒，-1 為永久）整包送出，攝影機視窗自行對照淡入淡出。

| 檔案 | 內容 |
|---|---|
| `src/main.js` | 移除 `sanitizeEffectsCommand`／`dispatchEffects`／`toggleEffects`／`effectsState`。新增 `fxActive`（`kind:id` → 目標攝影機、到期時間、計時器）、`toggleFx`（AR 同部位互斥、綜藝可疊加；倒數最長 4 秒）、`stopFx`、`setFxParams`、`fxPayloadFor(index)`、`broadcastFx`（送 `fx-apply` 給攝影機視窗、`fx-state` 給設定與小視窗；`refreshOverlays` 後也會重送）。新增小視窗 `createEffectsPanelWindow`／`hideEffectsPanelWindow`／`toggleEffectsPanel`／`setEffectsPanelCollapsed`，設定存在 `config.effectsPanel`（位置、置頂、折疊、頁籤、攝影機、時間）。快速鍵 `effects` 改為開關小視窗；系統匣新增「特效與 AR」。IPC：`fx-toggle`、`fx-stop`、`fx-params`、`get-fx-state`（攝影機視窗取自己的清單，控制視窗取全部狀態）、`open-effects-panel` 等 |
| `src/preload.js` | 舊的 `sendEffectsCommand` 等改為 `toggleFx`、`stopFx`、`setFxParams`、`getFxState`、`onFxState`、`onFxApply` 與小視窗用的 API |
| `src/effects.js` | 改寫為 `set(list)`：每個特效各自計時與淡入淡出；新增 19 種特效。顏色類用 CSS filter（熱感應用 `overlay.html` 內的 SVG 濾鏡 `#fxThermal`），畫面震動用 `transformFor()`，像素馬賽克讀取目前顯示的畫面（攝影機或去背後畫面）。文字（VHS、倒數、問號）在鏡像時會反轉回正 |
| `src/ar.js` | 改寫為 `set(list, params)`／`setParams`；新增 26 種物件（頭部 8、臉部 7、身體 4、綜藝 6）與 `AREA_OF`。頭上物件戴帽子時會往上移（`HAT_HEIGHT`）。翅膀：`drawBehind()` 由攝影機視窗在合成去背畫面時呼叫（人物之後、背景之前，`destination-over`）；原有背景時在 AR 層畫並挖空頭與上半身 |
| `src/overlay.js` / `overlay.html` | `applyFx()` 接收清單；`updateFilters()` 同時處理鏡像與震動；`drawResult()` 呼叫 `arLayer.drawBehind()`；顯示時向 main 取回目前清單 |
| `src/fx-catalog.js`（新增） | 特效與 AR 的名稱、分類、說明、縮圖（SVG），設定視窗與小視窗共用 |
| `src/effects-panel.html` / `.css` / `.js`（新增） | 「特效與 AR」小視窗，樣式沿用 `quick-position.css` 與其自訂下拉選單 |
| `src/settings.html` / `settings-extra.css` / `effects-settings.js` | 兩個區塊改為分類頁籤＋點一下立即套用＋「正在播放／目前搭配」列（可個別取消），移除「套用」按鈕；新增「開啟『特效與 AR』小視窗」按鈕；快速鍵名稱改為「開啟「特效與 AR」小視窗」 |
| `scripts/test-main-helpers.js` / `test-source-lifecycle.js` | 改測新的切換、部位互斥、未顯示提示、自動到期、參數範圍（共 46 項） |
| `scripts/verify-effects-electron.js` | 逐一截圖 25 種特效與所有 AR 物件，`--matte` 另測去背時的翅膀 |

注意：設定視窗的特效時間仍可選「自訂」秒數；小視窗只有 5、10、30 秒與永久。

第二次調整（同日）：`fx-catalog.js` 的 `effectGroups` 順序改為 fun、anim、filter、weather，`effects` 依此排序；設定視窗特效改為收合式分組（`effects-settings.js` 的 `ui.effectsOpen`，移除分類頁籤）；開啟小視窗按鈕移到兩區塊頂端並沿用 `quickWindowAction`／`primary` 樣式；預設攝影機改為 1（`config.effectsPanel.fxTarget`，舊的 `target` 欄位不再讀取，`toggleFx` 未指定時也用 1）。

第三次調整（同日）：「畫面與背景」預設目標改為攝影機 1（`settings.js` 的 `appearanceTarget` 初始與重設後為 `'0'`，`settings.html` 預設按鈕與說明文字同步修改）；「節慶與活動裝飾」預設目標也改為攝影機 1（`decoration-settings.js` 的 `target` 初始為 `'0'`）。

第四次調整（同日）：新增 `src/hover.css`，在 `settings.html`、`quick-position.html`、`effects-panel.html` 最後載入，統一所有按鈕的 hover／focus 樣式。原因：`settings.css` 的 `button:hover{background:#edf4ff}` 也套用到藍色按鈕（`.primary`、`.active`），造成白字配淺底看不清。之後新增按鈕時，藍色按鈕請沿用 `.primary` 或 `.active` 類別，就會自動有正確的滑過樣式。

**v0.3.4 已於 2026-12-03 發佈為正式版**（PR #17 合併到 main，由 `release.yml` 自動建置與發佈）；v0.3.3 沒有單獨發佈，內容包含在 v0.3.4。


## 八、v0.3.9 測試版：多國語系＋快速控制小視窗（2026-12-31，分支 `feature/i18n-panel`）

### 多國語系

- `src/i18n.js`（新增）：語言清單、`detect()`（依第一個系統語言判斷）、`translate()`、`t()`。網頁內每個文字節點與 `title`、`aria-label`、`placeholder`、`alt` 都會自動翻譯（MutationObserver），所以**程式與 HTML 繼續寫繁體中文**，使用者看到的是自己的語言。
- `src/i18n-strings.js`（新增）：繁體中文原文 → `[English, 简体中文, 日本語, 한국어]`。原文可含 `{0}`、`{1}`，例如 `已將攝影機 {0} 移到{1}。`；被代入的部分若也是已知文字會一起翻譯，用「、」串起的清單會逐項翻譯。
- **新增或修改任何介面文字後**，請執行 `python3 scripts/check-i18n.py`，它會列出還沒有翻譯的文字。用字串拼出來的句子（例如 `'播放中：'+names`）要另外加一筆含 `{0}` 的整句。
- 不要用畫面上的文字判斷程式邏輯（翻譯後會不同）。原本 `settings.js`、`decoration-settings.js` 用 `h2` 文字找「畫面與背景」區塊、快速鍵欄位比對「請按下快速鍵…」，已改為用元素與 `data-waiting` 判斷。
- 不想被翻譯的元素加 `data-i18n-skip`（語言選單中的語言名稱）。
- 主程序：`main.js` 以 `t()` 翻譯系統匣、應用程式選單、對話框、檔案選擇視窗與設定視窗標題；回傳給設定視窗的訊息維持中文，由網頁端翻譯。
- 語言設定存在 `config.language`（`auto` 或語言代碼）。未勾選「記錄設定」時，設定檔只寫 `{ rememberSettings: false, language }`。
- `preload.js`：`window.desktop.language`（同步取得，避免先閃中文）、`setLanguage()`、`onLanguageChanged()`。
- 畫在 canvas 上的文字（倒數「開始！」、今日主角綬帶與 AR 標籤）也會翻譯並使用對應字型。

### 快速控制小視窗

- 刪除 `quick-position.html`、`quick-position.js`；`effects-panel.*` 增加「快速排列」頁籤（`#layoutPane`）。`quick-position.css` 仍是小視窗的基本樣式，保留。
- `main.js`：`createEffectsPanelWindow(tab)` 可指定頁籤（已開啟時送 `panel-tab`）；`openQuickLayout()`、`openEffectsTab()`；折疊高度 100（保留頁籤列）。原本快速排列視窗的置頂、設定視窗最小化後恢復等行為改由這個視窗負責。`config.quickPanel` 只剩 `sourceIndex`。


## 九、v0.3.10／v0.3.11（2027-01-01）

- v0.3.10：「下載新版本」按鈕改為開啟 README（`UPDATE_PAGE_URL`，main.js 開頭）。
- v0.3.11：
  - 選攝影機或解析度即自動套用（`settings.js` 的 `applySources()`，已移除 `#save`）。
  - 攝影機畫面關閉按鈕 `#closeOverlay`（滑鼠移入才顯示）；主程序 `closeOverlayWindow(index)`：顯示 1 個 → 隱藏；顯示 2 個 → 改顯示另一個並留在原位置。
  - 「節慶活動」小視窗：`decoration-panel.html/.css/.js`；主程序 `createDecorationPanelWindow()`、`config.decorationPanel`；`save-decoration`／`import-decoration`／`load-decoration` 允許這個視窗呼叫；`sendStateToControls()` 把狀態同時送給設定視窗與這個小視窗。
  - 攝影機畫面右鍵選單：overlay 的 `contextmenu` → IPC `overlay-context-menu` → 主程序 `Menu.popup`。
- Mac 版：把 main 的發佈 commit 推到 `release/desktop-<版本>` 分支，`mac.yml` 會建置並自動上傳到同版本 Release（會等 Windows EXE 上傳完才更新 SHA256SUMS.txt）。
