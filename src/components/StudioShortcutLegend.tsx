export interface StudioShortcutItem {
  keys: string;
  labelEn: string;
  labelVi: string;
}

interface StudioShortcutLegendProps {
  lang: 'en' | 'vi';
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  items: readonly StudioShortcutItem[];
  hideFloatingButton?: boolean;
}

export function StudioShortcutLegend({
  lang,
  open,
  onToggle,
  onClose,
  items,
  hideFloatingButton = false,
}: StudioShortcutLegendProps) {
  const isVi = lang === 'vi';

  if (hideFloatingButton && !open) {
    return null;
  }

  return (
    <div className="no-print fixed top-14 right-3 z-50 flex max-w-[calc(100vw-24px)] flex-col items-end gap-2">
      {open && (
        <div
          role="dialog"
          aria-label={isVi ? 'Phím tắt điều khiển Studio' : 'Studio Keyboard Shortcuts'}
          data-testid="studio-shortcut-dialog"
          className="panel-card w-[280px] max-w-[calc(100vw-24px)] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)]/96 p-3 shadow-xl backdrop-blur-md"
        >
          <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--border)] pb-1.5">
            <span className="font-mono-tech text-[10px] font-extrabold tracking-[0.12em] uppercase text-[var(--accent-cyan)]">
              {isVi ? 'PHÍM TẮT STUDIO PRO' : 'STUDIO PRO SHORTCUTS'}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={isVi ? 'Đóng bảng phím tắt' : 'Close shortcuts'}
              className="font-mono-tech cursor-pointer rounded border border-[var(--border)] px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text)]"
            >
              ESC
            </button>
          </div>

          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {items.map((item) => (
              <li
                key={item.keys}
                className="flex items-center justify-between gap-2 text-[11px] text-[var(--text)]"
              >
                <span className="text-[var(--text-muted)]">
                  {isVi ? item.labelVi : item.labelEn}
                </span>
                <kbd className="font-mono-tech shrink-0 rounded border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--text)]">
                  {item.keys}
                </kbd>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!hideFloatingButton && (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-label={isVi ? 'Mở bảng phím tắt Studio (?)' : 'Toggle Studio Shortcuts (?)'}
          data-testid="studio-shortcut-pill"
          className="font-mono-tech inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)]/95 px-2.5 py-1.5 text-[10px] font-bold tracking-wider text-[var(--text)] shadow-md backdrop-blur-md transition-all hover:border-[var(--accent-cyan)]"
        >
          <kbd className="rounded bg-[var(--bg-navy)] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
            ?
          </kbd>
          <span className="hidden sm:inline">
            {isVi ? 'PHÍM TẮT' : 'SHORTCUTS'}
          </span>
        </button>
      )}
    </div>
  );
}
