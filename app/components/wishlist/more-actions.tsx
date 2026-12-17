import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from '../icon';

/** A native disclosure, enhanced with outside-click and Escape dismissal. */
export function WishMoreActions({
  children,
  initiallyOpen = false
}: {
  children: ReactNode;
  initiallyOpen?: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const dismiss = (event: PointerEvent) => {
      if (
        menu.open &&
        !menu.querySelector('dialog[open]') &&
        event.target instanceof Node &&
        !menu.contains(event.target)
      )
        menu.open = false;
    };
    // Only an open menu needs to inspect taps elsewhere on the page.
    const sync = () => {
      if (menu.open) document.addEventListener('pointerdown', dismiss);
      else document.removeEventListener('pointerdown', dismiss);
    };
    sync();
    menu.addEventListener('toggle', sync);
    return () => {
      menu.removeEventListener('toggle', sync);
      document.removeEventListener('pointerdown', dismiss);
    };
  }, []);
  return (
    <details
      ref={ref}
      open={initiallyOpen}
      className="wish-more"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || ref.current?.querySelector('dialog[open]')) return;
        event.preventDefault();
        if (ref.current) {
          ref.current.open = false;
          ref.current.querySelector('summary')?.focus({ preventScroll: true });
        }
      }}
      onBlur={(event) => {
        if (
          event.relatedTarget instanceof Node &&
          !event.currentTarget.contains(event.relatedTarget) &&
          !event.currentTarget.querySelector('dialog[open]')
        )
          event.currentTarget.open = false;
      }}
    >
      <summary>
        Edit this wish <Icon name="chevron" />
      </summary>
      <div className="wish-item-actions">{children}</div>
    </details>
  );
}
