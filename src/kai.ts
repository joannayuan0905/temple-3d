// 全字庫正楷體 (TW-Kai) subset, self-hosted: the 匾額 calligraphy and the 籤詩 card.
// Built by tools/make_kai_subset.py; license in public/fonts/LICENSE-TW-Kai.txt.

export const KAI_FAMILY = 'TW-Kai Temple';
export const KAI = `"${KAI_FAMILY}", "LXGW WenKai TC", "Noto Serif TC", "Noto Serif CJK TC", serif`;
const URL_ = `${import.meta.env.BASE_URL}fonts/tw-kai-temple.woff2`;

let pending: Promise<boolean> | null = null;

/** Register the face and resolve once its glyphs are usable (false on failure / timeout). */
export function loadKai(timeoutMs = 5000): Promise<boolean> {
  if (pending) return pending;
  pending = (async () => {
    try {
      const face = new FontFace(KAI_FAMILY, `url(${URL_}) format("woff2")`, { display: 'swap' });
      document.fonts.add(face);
      const ok = await Promise.race([
        face.load().then(() => document.fonts.load(`64px "${KAI_FAMILY}"`, '武聖廟千秋義氣浩氣長存')).then(() => true),
        new Promise<boolean>(r => setTimeout(() => r(false), timeoutMs)),
      ]);
      return ok && document.fonts.check(`64px "${KAI_FAMILY}"`, '武聖廟');
    } catch {
      return false;
    }
  })();
  return pending;
}
