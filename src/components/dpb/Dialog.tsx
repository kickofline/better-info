import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

interface LayerProps {
  title: string;
  /** Optional line under the title. */
  sub?: ComponentChildren;
  variant?: 'dialog' | 'drawer';
  size?: 'sm' | 'md' | 'lg';
  onClose: () => void;
  /** Blocks Escape and scrim clicks while a write is running. */
  busy?: boolean;
  head?: ComponentChildren;
  footer?: ComponentChildren;
  children: ComponentChildren;
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Floating layer: centered dialog, or right-side drawer that becomes a bottom sheet on phones. */
export function Layer({ title, sub, variant = 'dialog', size = 'md', onClose, busy, head, footer, children }: LayerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const auto = panel?.querySelector<HTMLElement>('[data-autofocus]');
    if (auto) auto.focus();
    else panel?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyRef.current) {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      if (previous && document.contains(previous)) previous.focus();
    };
  }, []);

  return (
    <div
      class={`bi-dpb-scrim is-${variant}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={panelRef}
        class={`bi-dpb-layer is-${variant} is-${size}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <header class="bi-dpb-layer-head">
          <div class="bi-dpb-layer-titles">
            {head}
            <h2 class="bi-dpb-layer-title">{title}</h2>
            {sub && <p class="bi-dpb-layer-sub">{sub}</p>}
          </div>
          <button type="button" class="bi-btn bi-btn-quiet bi-btn-sm bi-dpb-layer-close" onClick={onClose} disabled={busy}>
            Close
          </button>
        </header>
        <div class="bi-dpb-layer-body">{children}</div>
        {footer && <footer class="bi-dpb-layer-foot">{footer}</footer>}
      </div>
    </div>
  );
}
