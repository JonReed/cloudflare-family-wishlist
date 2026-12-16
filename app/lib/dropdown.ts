export type DropdownOption = {
  value: string;
  label: string;
  disabled?: boolean;
  notice?: 'reveal' | 'restrict';
};

export function matchingOptions(options: readonly DropdownOption[], query: string) {
  const term = query.trim().toLowerCase();
  return options.filter(
    (option) => option.value !== '' && option.label.toLowerCase().includes(term)
  );
}

// Navigate the enabled options, keeping the user's saved choice until they confirm.
export function moveOption(
  options: readonly DropdownOption[],
  active: string | undefined,
  key: string
) {
  const enabled = options.filter((option) => !option.disabled);
  const index = enabled.findIndex((option) => option.value === active);
  switch (key) {
    case 'Home':
      return enabled[0];
    case 'End':
      return enabled.at(-1);
    case 'PageUp':
      return enabled[Math.max(0, index - 8)];
    case 'PageDown':
      return enabled[Math.min(enabled.length - 1, index + 8)];
    case 'ArrowUp':
      return enabled[index <= 0 ? enabled.length - 1 : index - 1];
    case 'ArrowDown':
      return enabled[index + 1] ?? enabled[0];
    default:
      return undefined;
  }
}

export function prefixOption(
  options: readonly DropdownOption[],
  active: string | undefined,
  keys: string
) {
  const start = options.findIndex((option) => option.value === active);
  const prefix = keys.toLowerCase();
  const from = keys.length > 1 ? Math.max(0, start) : start + 1;
  return [...options.slice(from), ...options.slice(0, from)].find(
    (option) => !option.disabled && option.label.toLowerCase().startsWith(prefix)
  );
}

export function dropdownPlacement(
  field: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom' | 'width'>,
  viewport: { left: number; top: number; width: number; height: number },
  height: number
) {
  const margin = 10;
  const gap = 5;
  const width = Math.min(Math.max(field.width, 214), viewport.width - 2 * margin);
  const right = viewport.left + viewport.width - margin;
  const left = Math.max(
    viewport.left + margin,
    Math.min(width > field.width ? field.right - width : field.left, right - width)
  );
  const below = viewport.top + viewport.height - margin - field.bottom - gap;
  const above = field.top - gap - viewport.top - margin;
  // Seven single-line options, plus the menu's padding and border.
  const limit = 7 * 44 + 10;
  const up = below < Math.min(height, limit) && above > below;
  const maxHeight = Math.max(0, Math.min(limit, up ? above : below));
  const top = up ? field.top - gap - Math.min(height, maxHeight) : field.bottom + gap;
  return { left, top, width, maxHeight };
}
