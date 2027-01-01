# WebcamOverlay 雙攝影機浮動顯示工具

## v0.3.11 下載

[Windows 免安裝版](https://github.com/harmonica80/WebcamOverlay/releases/download/v0.3.11/WebcamOverlay-Portable-0.3.11.exe) · [Mac Apple Silicon](https://github.com/harmonica80/WebcamOverlay/releases/download/v0.3.11/WebcamOverlay-mac-arm64-0.3.11.zip) · [Mac Intel](https://github.com/harmonica80/WebcamOverlay/releases/download/v0.3.11/WebcamOverlay-mac-x64-0.3.11.zip) · [版本說明與 SHA-256](https://github.com/harmonica80/WebcamOverlay/releases/tag/v0.3.11)

- Windows 64 位元請下載 WebcamOverlay-Portable-0.3.11.exe。關閉舊版後把 EXE 放進原資料夾，保留旁邊的 Data。
- Mac 請從「關於這台 Mac」查看晶片。Apple Silicon 選 arm64，Intel 選 x64。解壓縮後將 WebcamOverlay 拖進「應用程式」。首次使用請允許攝影機權限。可從選單列圖示開啟設定，偏好設定存在使用者的「應用程式支援」資料夾。
- Windows 未做發行者簽章。Mac 僅使用本機簽章，未經 Apple 開發者簽章與公證，系統可能阻擋開啟。請先比對 SHA256SUMS.txt 並確認來源。Mac 實體雙鏡頭、全螢幕置頂和長時間使用仍待實機驗證。

## 瀏覽器擴充版（Chrome／Firefox）

不想安裝程式，也可以使用瀏覽器擴充版，在網頁上浮動顯示一至兩個攝影機，同樣有 34 種綜藝特效、44 種 AR 物件、AI 去背與節慶裝飾，適合線上教學、網頁簡報與錄影。

- [Chrome 線上應用程式商店](https://chromewebstore.google.com/detail/webcam-overlay-%E9%9B%99%E6%94%9D%E5%BD%B1%E6%A9%9F%E6%B5%AE%E5%8B%95%E9%A1%AF%E7%A4%BA/jmjobaljipencgdkdhdbcechfokgacnn?hl=zh-TW)：Chrome 116 以上，Microsoft Edge 等 Chromium 瀏覽器也可安裝。
- [Firefox 附加元件](https://addons.mozilla.org/zh-TW/firefox/addon/webcam-overlay-%E9%9B%99%E6%94%9D%E5%BD%B1%E6%A9%9F%E6%B5%AE%E5%8B%95%E9%A1%AF%E7%A4%BA/)：Firefox 121 以上。
- 安裝後點工具列的擴充功能圖示，按「啟用並開啟完整設定」並允許攝影機權限，就能在目前的網頁上顯示攝影機。彈出視窗可快速切換顯示一個／兩個／隱藏、攝影機來源、外形、背景處理與節慶裝飾。
- 快速鍵：Chrome 為 Alt + Shift + E（特效與 AR 小視窗）、Alt + Shift + V（切換顯示）、Alt + Shift + S（交換來源）；Firefox 為 Ctrl + Alt + E／W／S。
- 擴充版只在瀏覽器分頁內顯示；要讓攝影機浮在所有程式之上（例如 PowerPoint 全螢幕簡報），請使用上方的 Windows／Mac 桌面版。

## 多國語系與快速控制小視窗（v0.3.9）

- **五種介面語言**：English、繁體中文、简体中文、日本語、한국어。預設依照系統語言自動選擇，也可從設定視窗右上角的「語言」選單切換，所有視窗立即更新。
- **「快速控制」小視窗**：快速排列、特效、AR 合併在同一個置頂小視窗，用三個頁籤切換；快速鍵 Ctrl + Alt + E。
- **「節慶活動」小視窗**：節慶與活動裝飾的獨立置頂小視窗。
- **攝影機畫面右鍵選單**：可開啟設定視窗與各個小視窗；滑鼠移入時右上角有關閉按鈕。

## 攝影機特效與 AR

- **攝影機特效（34 種）**：綜藝效果、動畫、畫面濾鏡、天氣氛圍四類，點一下立即播放、再點一下停止，可同時播放多個。
- **AR 效果（44 種）**：偵測臉部後在頭部、臉部、身體戴上物件，另有大頭公仔等綜藝效果，物件會跟著臉移動。
- 特效、AR、畫面與背景、節慶裝飾預設只套用到攝影機 1；按鈕滑過樣式更清楚。

## v0.3.2 去背模型全面更新


- **影片去背（RVM，預設）**：Robust Video Matting 專為網路攝影機設計，跨影格保留狀態，閃爍少、髮絲與手指完整，並以模型預測的前景色去除邊緣殘留的背景色。
- **四種去背模式**：影片去背（RVM）、進階（PP-MattingV2）、品質（MediaPipe 多類別）、快速。需要 WebGPU 的模式無法使用時，自動改用品質模式並顯示提示。
- **GPU 邊緣修整**：所有模式都以攝影機畫面為導引，在 GPU 上把遮罩放大到畫面解析度，並加上動作感知防閃爍。
- **更小的程式**：PP-MattingV2 改用 FP16、裝飾圖改用 WebP、移除舊版 MediaPipe 與重複檔案。
- **授權變更**：因包含 GPL-3.0 的 RVM，程式碼改以 GPL-3.0 釋出；詳見 [LICENSE](LICENSE) 與 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

舊版本說明請見 [CHANGELOG.md](CHANGELOG.md)。

## 功能總覽

### 攝影機來源

- 掃描 Windows 可用的攝影機裝置。
- 最多指定兩個不同的攝影機來源。
- 顯示一個畫面時，點擊畫面可在兩個來源間切換。
- 顯示兩個畫面時，點擊任一畫面可交換兩個來源。
- 隱藏的攝影機會釋放裝置，避免切換時互相占用。
- 攝影機中斷時顯示提示，並自動嘗試重新連線。

### 浮動視窗

- 隱藏、顯示一個、顯示兩個三種狀態。
- 無標題列，可拖曳到任意螢幕。
- 支援多螢幕與不同解析度／DPI。
- 永遠置頂顯示，切換到其他程式後仍保持顯示。
- 滑鼠滾輪平滑縮放，維持正確畫面比例。
- 勾選記錄設定後，記住每個視窗的位置與大小。

### 畫面外觀

- 矩形、圓角矩形、圓形外形。
- 白色、黑色、藍色及自訂框線顏色。
- 框線粗細可調整，預設 5 px。
- 圓角大小可調整，預設 20 px。
- 陰影開關。
- 圓形模式使用真正的圓形裁切，避免出現方形外露。
- 水平鏡像可自行開啟，預設為關閉。

### 快速排列

- 位於「快速控制」小視窗的「快速排列」頁籤，可折疊為只顯示頁籤，並能保持置頂。
- 同一頁同時提供單一攝影機九宮格位置與六種雙攝影機排列。

### 背景處理

- 原有背景。
- 背景模糊，可調整模糊程度。
- 人物去背，背景以透明方式顯示，可看見後方視窗。
- 虛擬背景：內建照片、純色或自訂圖片。
- 去背模式：影片去背（RVM）、進階（PP-MattingV2）、品質（MediaPipe 多類別）、快速。
- 攝影機特效：25 種，分為畫面濾鏡、天氣氛圍、動畫、綜藝效果；點一下立即播放、再點一下停止，可設定秒數或永久。
- AR 效果：37 種，偵測臉部後在頭部、臉部、身體戴上物件，另有大頭公仔、頭頂冒火等綜藝效果；點一下立即戴上、再點一下取下。
- 「特效與 AR」小視窗：像快速排列一樣置頂，用頁籤切換特效與 AR；快速鍵 Ctrl + Alt + E 或系統匣開啟。
- 所有模型隨程式封裝、離線執行，攝影機影像不會離開電腦。
- RVM 與進階模式需要支援 WebGPU 與 FP16 的顯示卡（近年 NVIDIA、AMD、Intel 內顯多可支援）。

### 快速鍵

- 循環切換隱藏／一個／兩個畫面。
- 直接隱藏、顯示一個或顯示兩個畫面。
- 交換攝影機來源。
- 快速鍵可在設定頁點選按鍵方塊後直接錄製。
- 僅使用 Windows 按鍵格式，例如 `Ctrl`、`Alt`、`Shift`、`F8`。
- 儲存時檢查格式及是否與其他程式衝突。

### 系統整合與設定

- 系統匣圖示與右鍵選單。
- 從系統匣快速開啟設定、切換顯示狀態、交換來源或結束程式。
- 外觀與攝影機設定即時套用。
- 設定保存於可攜版 EXE 旁的 `Data\settings.json`，可隨整個資料夾搬移。
- 預設不保存使用設定。勾選視窗下方的記錄選項後，攝影機來源、顯示狀態、個別外觀、快速鍵及視窗位置才會自動保存並於下次啟動套用。
- 設定視窗底部可將所有設定重設為預設值，執行前會再次確認。
- 設定頁底部提供「述文老師學習網開發」連結。
- 使用標準 PNG 應用程式與系統匣圖示。

## 設定畫面

![Webcam Overlay 設定畫面](docs/settings-screenshot.png)

## 使用方式

1. 下載並執行免安裝 EXE。
2. 在設定頁按「重新偵測」，選擇來源 1 與來源 2。
3. 選擇顯示狀態及外觀、背景效果。
4. 關閉設定頁後，使用浮動視窗、系統匣或自訂快速鍵操作。

## 開發與建置

```powershell
npm.cmd install            # 也會複製執行檔案並下載品質模式模型
npm.cmd start
npm.cmd test               # 回歸測試
npm.cmd run build:portable # 產生 release\WebcamOverlay-Portable-<版本>.exe
```

- `scripts/sync-vendor.js`：從 node_modules 複製 ONNX Runtime 與 MediaPipe Tasks 執行檔到 `src/vendor`。
- `scripts/fetch-models.js`：下載 selfie multiclass 模型（Google 官方網址）並核對 SHA-256；建置時必須成功，`npm install` 時失敗只會提示。
- `npx electron scripts/verify-matting-electron.js`：以合成攝影機實際執行所有去背模式，輸出到 `release/matte-qa`。沒有 GPU 的環境可加上環境變數 `WEBCAM_QA_CPU=1`。

模型來源與轉換：

| 檔案 | 來源 | 處理 |
|---|---|---|
| `vendor/rvm/rvm_mobilenetv3_webgpu.onnx` | RobustVideoMatting v1.0.0 官方 FP32 ONNX | 以 `scripts/patch-rvm-model.py` 將通道數補齊為 4 的倍數，避開 ONNX Runtime WebGPU 卷積錯誤；結果與原模型相同 |
| `vendor/ppmatting/ppmattingv2_fp16.onnx` | v0.2.34 修正後的 PP-MattingV2 ONNX | 移除 Resize 空輸入後轉 FP16（輸入輸出維持 FP32），與 FP32 最大透明度差 0.03 |
| `vendor/mediapipe/selfie_segmentation*.tflite` | 原本隨程式附帶的 MediaPipe 模型 | 以 tflite-support 加入 Tasks API 需要的正規化 metadata（mean 0、std 255） |
| `vendor/mediapipe/selfie_multiclass_256x256.tflite` | Google MediaPipe 官方 | 由 `fetch-models.js` 下載 |

專案原始碼位於 [GitHub WebcamOverlay](https://github.com/harmonica80/WebcamOverlay)。
