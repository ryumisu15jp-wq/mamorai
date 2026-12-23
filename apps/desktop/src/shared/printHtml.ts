/**
 * HTML を印刷（PDF保存）ダイアログで開く。
 * 別ウィンドウ（window.open）を使わないので、ブラウザのポップアップブロックにかからない。
 * 承認の通信が終わってから出力する場合のように、ボタンを押した直後でない場面でも使える。
 */
export function printHtml(html: string): boolean {
  if (typeof document === 'undefined') return false
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
  document.body.appendChild(frame)
  const win = frame.contentWindow
  const doc = win?.document
  if (win === null || win === undefined || doc === undefined) { frame.remove(); return false }
  doc.open(); doc.write(html); doc.close()
  const cleanup = (): void => { window.setTimeout(() => frame.remove(), 1000) }
  win.addEventListener('afterprint', cleanup)
  // 画像（QR）の読み込みを待ってから印刷する
  window.setTimeout(() => {
    try { win.focus(); win.print() } catch { cleanup() }
  }, 400)
  window.setTimeout(cleanup, 120000)
  return true
}
