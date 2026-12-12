# 靜檐 · 歸心之所

一座安靜的台灣廟宇，從一張水墨平面圖折疊立起。

滾動頁面，相機會穿過三川門、青石廟埕、天公爐的細煙，最後走進正殿的燭光裡。整體節奏參考台北行天宮那種寬敞、對稱、不喧鬧的空間：飛簷燕尾、朱紅木柱、成排的暖紅燈籠，暮色慢慢轉成夜。

## 章節

1. **墨線成殿**：米紙上的水墨平面圖暈開，摺紙般升起成黏土模型，再隨著墨色波前著上真實材質
2. **廟埕石階**：跨過門檻，青石中庭、竹影與成排燈籠
3. **天公爐畔**：細煙緩緩上升
4. **正殿微光**：木格門打開，走進安靜的正殿
5. **靜心片刻**：高處俯瞰夜色中的廟。可以切換成自由漫步，也可以打開合成的鐘聲與微風聲（預設靜音）

## 技術

- Vite + TypeScript + Three.js
- 正殿關聖帝君坐像：真實廟宇神像的 3D 掃描（見下方「致謝與授權」），原檔約 100 萬三角面，經 `tools/prep_scan_glb.mjs`（gltf-transform + meshoptimizer）合併、焊接、簡化成約 10 萬三角面，貼圖裁掉未使用區域後壓成 2560×1920 JPEG，並量化頂點屬性，最終 `public/models/guan-yu.glb` 約 5.6 MB；保留掃描原有的彩繪貼圖，只在 shader 裡微調光澤；載入前顯示空寶座，載入失敗也保留空寶座
- 石紋、檜木紋、朱漆、屋瓦、木格門都用 CanvasTexture 程序化產生（含 bump／roughness）
- 平面圖 canvas 和每個 3D 摺紙樞紐都讀同一份 `src/layout.ts`，墨線剛好落在牆體下方，比例 1:1
- 單一後製 pass 處理：景深（16-tap Vogel disk）、開場期間的 Scharr 墨線輪廓、ACES Filmic 色調映射、暈影與細微顆粒
- 標題是程序生成的乾筆書法墨版（`tools/make_title_plate.py`），再用光學 alpha 萃取成透明 WebP，以筆刷遮罩逐步顯現
- 支援 `prefers-reduced-motion`；手機會自動降低 pixel ratio、粒子數、陰影解析度與光源數

## 操作

| 按鍵 | 功能 |
| --- | --- |
| 滾動 | 推進章節（向上滾回去，廟會重新摺回平面圖） |
| `O` | 切換自由漫步／導覽 |
| `E` | 自由漫步時互動：敲鐘、上香、擲筊、求籤（手機用右下互動鈕） |
| `Esc` | 關閉籤詩卡／擲筊結果，或離開自由漫步 |
| `M` | 聲音開關 |
| `H` | 隱藏介面 |
| `R` | 回到開頭 |

網址參數 `?skipIntro=1` 會直接跳到第一章。

## 開發

```bash
npm install
npm run dev      # 本機開發
npm run build    # 型別檢查 + 建置
```

部署到 GitHub Pages：

```bash
npx vite build --base=/temple-3d/
```

## 求籤（六十甲子籤）

正殿龍邊（右側）的竹籤筒可以求籤：走近後按 `E`（手機點右下「求籤」），或在「神桌」章節按「求籤」。

1. 搖籤：籤筒前傾搖動，一支籤浮出，得到籤號與干支。
2. 擲筊請示：鏡頭走到神桌前擲筊。**聖筊才算確認**；笑筊、陰筊可以再擲，每支籤最多擲三次，三次都沒有聖筊就放回籤筒重新抽。
3. 解籤：顯示籤頭（第幾籤、干支、吉凶）、直書的四句七言籤詩，以及白話解籤與事業／感情／健康建議。

籤詩依常見的媽祖／關帝廟六十甲子籤版本（`src/fortunes.ts`，各廟用字略有出入）；吉凶標註與白話解籤是本站撰寫的，僅供參考。

## 匾額與楷書字型

三面匾（三川門「武聖廟」、正殿簷下「千秋義氣」、殿內「浩氣長存」）在 `src/scene/plaque.ts`：多層線腳的漆框、卷草角花帶、內凹的漆面匾心、由右至左的立體貼金字，加上款、下款與朱印。字面高度圖轉成 normal map，再配 roughness／metalness map（金箔亮而滑、漆面較霧），上緣前傾 12°–15°。

匾額與籤詩使用 **全字庫正楷體（TW-Kai）** 的子集（`public/fonts/tw-kai-temple.woff2`），只保留用到的字，載入完成後才開始畫匾額 canvas。換字或改籤詩後要重新產生子集：

```bash
# 字型來源：https://www.cns11643.gov.tw/opendata/Fonts_Kai.zip（取 TW-Kai-98_1.ttf）
python3 tools/make_kai_subset.py /path/to/TW-Kai-98_1.ttf
```

## 標題墨版

```bash
python3 tools/make_title_plate.py <繁體楷書字型.ttf> tools/title_plate_master.png
python3 extract_ink_alpha.py tools/title_plate_master.png public/assets/title-ink-sumi.webp \
  --top-color "#1c1815" --bottom-color "#3a2f27" --max-width 2300
```

字型使用 LXGW WenKai TC（霞鶩文楷 TC，可顯示繁體字）。Ma Shan Zheng 缺少「靜」「歸」等繁體字形，所以沒有採用。

## 致謝與授權

- 3D 神像掃描：[Guan gong_01(1M)](https://sketchfab.com/3d-models/guan-gong-011m-196bb8d09de94faea76cc5b58731536d) by [pan.jin.art](https://sketchfab.com/pan.jin.art)，以 [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) 授權。
  This work is based on "Guan gong_01(1M)" by pan.jin.art licensed under CC-BY-4.0. 本專案已將模型合併、簡化面數、壓縮貼圖並調整縮放與朝向後使用；網站畫面左上角亦標示此出處。
- 石紋、木紋等 PBR 貼圖來自 Poly Haven（CC0）。
- 匾額與籤詩字型：數位發展部「全字庫正楷體」（TW-Kai），依[政府資料開放授權條款第 1 版](https://data.gov.tw/license)使用（該字型同時以 SIL OFL 1.1 釋出），本站僅做子集化。授權全文見 `public/fonts/LICENSE-TW-Kai.txt`。
