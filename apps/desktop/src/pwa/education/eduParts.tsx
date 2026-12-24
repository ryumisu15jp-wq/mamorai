// [勤務員アプリ・社内教育] 共通の小さな部品（アイコン・戻るボタン）
export function Back({ onClick, label }: { onClick: () => void; label: string }): JSX.Element {
  return <button type="button" className="ed-back" aria-label={label} onClick={onClick}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg></button>
}
export const ICON = {
  play: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM10 9v6l5-3z',
  test: 'M9 5h10M9 12h10M9 19h10M4 5l1.5 1.5L8 4M4 12l1.5 1.5L8 11M4 19l1.5 1.5L8 18',
  book: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16',
}
export function Icon({ d, done, small }: { d: string; done?: boolean; small?: boolean }): JSX.Element {
  return <span className={`ed-ic${done === true ? ' ok' : ''}${small === true ? ' sm' : ''}`}><svg aria-hidden="true" viewBox="0 0 24 24"><path d={d} /></svg></span>
}
