import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent
} from 'react';
import {
  dropdownPlacement,
  matchingOptions,
  moveOption,
  prefixOption,
  type DropdownOption
} from '../lib/dropdown';
import { Icon } from './icon';

type DropdownProps = {
  id: string;
  name: string;
  label: string;
  defaultValue: string;
  options: readonly DropdownOption[];
  describedBy?: string;
  disabled?: boolean;
  required?: boolean;
  initialFocus?: boolean;
  searchPlaceholder?: string;
};

const subscribe = () => () => {};
const supportsPopover = () =>
  typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;
const serverSnapshot = () => false;

// A top-layer popover can extend beyond a scrollable edit dialog. Set only
// measured lengths through the CSSOM, without injecting a document stylesheet.
function placeList(field: HTMLElement, list: HTMLElement, dismiss: () => void) {
  const viewport = window.visualViewport;
  const layout = () => {
    const rect = field.getBoundingClientRect();
    const bounds = {
      left: viewport?.offsetLeft ?? 0,
      top: viewport?.offsetTop ?? 0,
      width: viewport?.width ?? document.documentElement.clientWidth,
      height: viewport?.height ?? window.innerHeight
    };
    if (
      rect.bottom < bounds.top ||
      rect.top > bounds.top + bounds.height ||
      field.matches(':disabled')
    ) {
      dismiss();
      return;
    }
    const { left, top, width, maxHeight } = dropdownPlacement(rect, bounds, list.scrollHeight + 2);
    list.style.left = `${left}px`;
    list.style.top = `${top}px`;
    list.style.width = `${width}px`;
    list.style.maxHeight = `${maxHeight}px`;
  };
  list.showPopover();
  layout();
  const observer = new ResizeObserver(layout);
  observer.observe(field);
  observer.observe(list);
  const scroll = (event: Event) => {
    if (event.target !== list) layout();
  };
  window.addEventListener('scroll', scroll, true);
  window.addEventListener('resize', layout);
  viewport?.addEventListener('resize', layout);
  viewport?.addEventListener('scroll', layout);
  return () => {
    observer.disconnect();
    window.removeEventListener('scroll', scroll, true);
    window.removeEventListener('resize', layout);
    viewport?.removeEventListener('resize', layout);
    viewport?.removeEventListener('scroll', layout);
    if (list.matches(':popover-open')) list.hidePopover();
  };
}

/** The select owns the submitted value, native validation and no-script fallback. */
export function Dropdown({
  id,
  name,
  label,
  defaultValue,
  options,
  describedBy,
  disabled,
  required,
  initialFocus,
  searchPlaceholder
}: DropdownProps) {
  const enhanced = useSyncExternalStore(subscribe, supportsPopover, serverSnapshot);
  const select = useRef<HTMLSelectElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ keys: '', at: 0 });
  const [value, setValue] = useState(defaultValue);
  const [invalid, setInvalid] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState<string>();
  const expanded = enhanced && open && !disabled;
  const selected = options.find((option) => option.value === value) ?? options[0];
  const choices = expanded ? matchingOptions(options, query) : [];
  const active =
    choices.find((option) => option.value === highlight && !option.disabled) ??
    choices.find((option) => !option.disabled);
  const listId = useId();
  const labelId = `${id}-label`;
  const optionId = (index: number) => `${listId}-${index}`;
  const dismiss = useCallback(() => {
    setOpen(false);
    setQuery('');
    typed.current = { keys: '', at: 0 };
  }, []);

  useLayoutEffect(() => {
    const field = select.current;
    if (!field || !enhanced) return;
    const sync = () => {
      setValue(field.value);
      setInvalid(false);
    };
    const reset = () => {
      dismiss();
      queueMicrotask(sync);
    };
    const form = field.form;
    sync();
    form?.addEventListener('reset', reset);
    window.addEventListener('pageshow', sync);
    return () => {
      form?.removeEventListener('reset', reset);
      window.removeEventListener('pageshow', sync);
    };
  }, [enhanced, dismiss]);

  useLayoutEffect(() => {
    const field = root.current?.querySelector<HTMLElement>('[role="combobox"]');
    if (!field || !list.current) return;
    if (!expanded) {
      // Typing again after Enter or Escape should replace the currency label.
      if (field instanceof HTMLInputElement && field === document.activeElement) field.select();
      return;
    }
    const outside = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) dismiss();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    const cleanup = placeList(field, list.current, dismiss);
    return () => {
      cleanup();
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
    };
  }, [expanded, dismiss]);

  useLayoutEffect(() => {
    const menu = list.current;
    const row = menu?.querySelector<HTMLElement>('[data-highlight]');
    if (!menu || !row) return;
    if (
      row.offsetTop < menu.scrollTop ||
      row.offsetTop + row.offsetHeight > menu.scrollTop + menu.clientHeight
    ) {
      menu.scrollTop = row.offsetTop - (menu.clientHeight - row.offsetHeight) / 2;
    }
  }, [expanded, active?.value, query]);

  function choose(option: DropdownOption) {
    const field = select.current;
    if (!field || field.matches(':disabled') || option.disabled) return;
    field.value = option.value;
    field.dispatchEvent(new Event('change', { bubbles: true }));
    dismiss();
    document.getElementById(id)?.focus({ preventScroll: true });
  }

  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey) return;
    const key = event.key;
    if (key === 'Tab') {
      dismiss();
      return;
    }
    if (key === 'Escape' && expanded) {
      event.preventDefault();
      event.stopPropagation();
      dismiss();
      return;
    }
    if (key === 'Enter' || (key === ' ' && !searchPlaceholder)) {
      event.preventDefault();
      if (expanded) {
        if (active) choose(active);
      } else {
        setHighlight(value);
        setOpen(true);
      }
      return;
    }
    if (searchPlaceholder && (key === 'Home' || key === 'End')) return;
    const entries = expanded ? choices : matchingOptions(options, '');
    const next = moveOption(entries, expanded ? active?.value : value, key);
    if (next) {
      event.preventDefault();
      setHighlight(next.value);
      setOpen(true);
    } else if (!searchPlaceholder && key.length === 1 && !event.altKey) {
      event.preventDefault();
      const now = event.timeStamp;
      const keys = (now - typed.current.at < 650 ? typed.current.keys : '') + key;
      const current = expanded ? active?.value : value;
      const match = prefixOption(entries, current, keys) ?? prefixOption(entries, current, key);
      typed.current = { keys, at: now };
      if (match) {
        setHighlight(match.value);
        setOpen(true);
      }
    }
  }

  const trigger = {
    id,
    disabled,
    role: 'combobox',
    className: 'form-control dropdown-trigger',
    'data-dialog-initial-focus': initialFocus ? '' : undefined,
    'aria-required': required,
    'aria-invalid': invalid || undefined,
    'aria-describedby': invalid ? `${id}-error` : describedBy,
    'aria-controls': listId,
    'aria-expanded': expanded,
    'aria-activedescendant': active ? optionId(choices.indexOf(active)) : undefined,
    onKeyDown: keyDown
  };
  return (
    <>
      <label htmlFor={id} className="form-label" id={labelId}>
        {label}
      </label>
      <div className="dropdown" ref={root}>
        <select
          id={enhanced ? undefined : id}
          name={name}
          aria-describedby={describedBy}
          className="form-control"
          hidden={enhanced}
          ref={select}
          required={required}
          disabled={disabled}
          defaultValue={defaultValue}
          data-dialog-initial-focus={!enhanced && initialFocus ? '' : undefined}
          onChange={(event) => {
            setValue(event.currentTarget.value);
            setInvalid(false);
          }}
          onInvalid={(event) => {
            if (!enhanced) return;
            event.preventDefault();
            setInvalid(true);
            document.getElementById(id)?.focus();
          }}
        >
          {options.map((option) => (
            <option
              key={option.value}
              value={option.value}
              disabled={option.disabled}
              data-visibility-notice={option.notice}
            >
              {option.label}
            </option>
          ))}
        </select>
        {enhanced &&
          (searchPlaceholder ? (
            <input
              {...trigger}
              type="text"
              autoComplete="off"
              spellCheck={false}
              aria-autocomplete="list"
              placeholder={searchPlaceholder}
              value={expanded ? query : (selected?.label ?? '')}
              onFocus={(event) => {
                if (!expanded) event.currentTarget.select();
              }}
              onClick={() => {
                if (!expanded) {
                  setHighlight(value);
                  setOpen(true);
                }
              }}
              onChange={(event) => {
                setQuery(event.currentTarget.value);
                setHighlight(undefined);
                setOpen(true);
              }}
            />
          ) : (
            <button
              {...trigger}
              type="button"
              onClick={(event) => {
                event.currentTarget.focus({ preventScroll: true });
                if (expanded) dismiss();
                else {
                  setHighlight(value);
                  setOpen(true);
                }
              }}
            >
              <span>{selected?.label}</span>
            </button>
          ))}
        <Icon name="chevron" />
        {enhanced && (
          <div
            ref={list}
            id={listId}
            className="dropdown-list"
            popover="manual"
            role="listbox"
            tabIndex={-1}
            aria-labelledby={labelId}
            onMouseDown={(event) => event.preventDefault()}
          >
            {choices.map((option, index) => (
              <div
                key={option.value}
                id={optionId(index)}
                role="option"
                aria-disabled={option.disabled || undefined}
                aria-selected={value === option.value}
                data-highlight={option === active ? '' : undefined}
                onClick={() => choose(option)}
              >
                <span>{option.label}</span>
                {value === option.value && <Icon name="tick" />}
              </div>
            ))}
            {expanded && !choices.length && (
              <div role="option" aria-disabled="true">
                <span role="status">No matches</span>
              </div>
            )}
          </div>
        )}
        {invalid && (
          <span role="alert" className="dropdown-error" id={`${id}-error`}>
            {selected?.value === '' ? selected.label : 'Choose an option'} before continuing.
          </span>
        )}
      </div>
    </>
  );
}
