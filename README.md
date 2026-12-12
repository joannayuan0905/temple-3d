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
- 正殿關聖帝君坐像：以參考圖經 TRELLIS（image-to-3D）生成的 GLB（`public/models/guan-yu.glb`，約 1.5 MB、43k 三角面，自帶雕花寶座），`tools/prep_glb.py` 補上平滑法線、轉 JPEG 貼圖；載入前顯示空寶座，載入失敗也保留空寶座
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

## 標題墨版

```bash
python3 tools/make_title_plate.py <繁體楷書字型.ttf> tools/title_plate_master.png
python3 extract_ink_alpha.py tools/title_plate_master.png public/assets/title-ink-sumi.webp \
  --top-color "#1c1815" --bottom-color "#3a2f27" --max-width 2300
```

字型使用 LXGW WenKai TC（霞鶩文楷 TC，可顯示繁體字）。Ma Shan Zheng 缺少「靜」「歸」等繁體字形，所以沒有採用。
