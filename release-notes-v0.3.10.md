# v0.3.10 修正下載新版本按鈕

## 下載與使用

- Windows 64 位元請下載 WebcamOverlay-Portable-0.3.10.exe。關閉舊版後把 EXE 放進原資料夾，保留旁邊的 Data。
- Mac 請從「關於這台 Mac」查看晶片。Apple Silicon 選 arm64，Intel 選 x64。解壓縮後將 WebcamOverlay 拖進「應用程式」。首次使用請允許攝影機權限。可從選單列圖示開啟設定，偏好設定存在使用者的「應用程式支援」資料夾。
- Windows 未做發行者簽章。Mac 僅使用本機簽章，未經 Apple 開發者簽章與公證，系統可能阻擋開啟。請先比對 SHA256SUMS.txt 並確認來源。

## 更新重點

- 修正設定視窗底部「下載新版本」按鈕按下後沒有反應的問題；現在會開啟 GitHub 說明頁（README），可選擇 Windows、Mac 或瀏覽器擴充版下載。
- 其他功能與 v0.3.9 相同（多國語系、快速控制小視窗）。
