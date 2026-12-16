import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Dropdown } from '../app/components/dropdown';
import { dropdownPlacement, matchingOptions, moveOption, prefixOption } from '../app/lib/dropdown';

const visibility = [
  { value: 'except-recipient', label: 'Family except Sam' },
  { value: 'only-creator', label: 'Only Alex', disabled: true },
  { value: 'everyone', label: 'Everyone', notice: 'reveal' }
] as const;

describe('Dropdown before enhancement', () => {
  it('renders one labelled, submittable select with the saved audience and its notices', () => {
    const html = renderToStaticMarkup(
      <Dropdown
        label="Visible to"
        id="audience"
        name="visibility"
        describedBy="audience-hint"
        options={visibility}
        defaultValue="everyone"
      />
    );
    expect(html).toContain('for="audience"');
    expect(html.match(/name="visibility"/g)).toHaveLength(1);
    expect(html).toContain(
      '<select id="audience" name="visibility" aria-describedby="audience-hint"'
    );
    expect(html).toMatch(/<option [^>]*disabled=""[^>]*>Only Alex/);
    expect(html).toMatch(
      /<option [^>]*data-visibility-notice="reveal"[^>]*selected=""[^>]*>Everyone/
    );
    expect(html).not.toMatch(/<select[^>]* hidden|role="(?:combobox|listbox)"/);
  });

  it('keeps required buyer validation and initial focus on an empty choice', () => {
    const html = renderToStaticMarkup(
      <Dropdown
        label="Gift buyer"
        id="buyer"
        name="buyerId"
        options={[
          { value: '', label: 'Choose a family member', disabled: true },
          { value: 'alex', label: 'Alex' }
        ]}
        defaultValue=""
        required
        initialFocus
      />
    );
    expect(html).toMatch(/<select [^>]*required=""[^>]*data-dialog-initial-focus=""/);
    expect(html).toMatch(/<option [^>]*disabled=""[^>]*selected=""[^>]*>Choose a family member/);
  });

  it('keeps search out of the form submission and disables a pending currency field', () => {
    const html = renderToStaticMarkup(
      <Dropdown
        id="currency"
        label="Currency"
        name="currency"
        searchPlaceholder="Search by code or name"
        options={[{ value: 'GBP', label: 'GBP – British Pound' }]}
        defaultValue="GBP"
        disabled
      />
    );
    expect(html).toMatch(/<select [^>]*disabled=""/);
    expect(html).not.toContain('<input');
  });
});

describe('Dropdown choices', () => {
  it('filters by currency code or name, excluding the empty placeholder', () => {
    const codes = [
      { value: '', label: 'Choose a currency', disabled: true },
      { value: 'EUR', label: 'EUR – Euro' },
      { value: 'GBP', label: 'GBP – British Pound' }
    ];
    expect(matchingOptions(codes, '')).toEqual(codes.slice(1));
    expect(matchingOptions(codes, ' eUr ')).toEqual([codes[1]]);
    expect(matchingOptions(codes, 'pound')).toEqual([codes[2]]);
    expect(matchingOptions(codes, 'missing')).toEqual([]);
  });

  it('skips disabled entries in both directions, wraps and handles missing values', () => {
    expect(moveOption(visibility, 'except-recipient', 'ArrowDown')).toBe(visibility[2]);
    expect(moveOption(visibility, 'everyone', 'ArrowUp')).toBe(visibility[0]);
    expect(moveOption(visibility, 'everyone', 'ArrowDown')).toBe(visibility[0]);
    expect(moveOption(visibility, undefined, 'ArrowUp')).toBe(visibility[2]);
    expect(moveOption(visibility, '', 'ArrowDown')).toBe(visibility[0]);
    expect(moveOption(visibility, 'everyone', 'Home')).toBe(visibility[0]);
    expect(moveOption(visibility, undefined, 'End')).toBe(visibility[2]);
    expect(moveOption(visibility, 'everyone', 'PageUp')).toBe(visibility[0]);
    expect(moveOption(visibility, undefined, 'PageDown')).toBe(visibility[2]);
    expect(moveOption([visibility[1]], undefined, 'ArrowDown')).toBeUndefined();
    expect(moveOption([], undefined, 'ArrowUp')).toBeUndefined();
    expect(moveOption(visibility, 'everyone', 'Escape')).toBeUndefined();
  });

  it('matches typed prefixes, cycles repeated initials and skips unavailable choices', () => {
    const options = [...visibility, { value: 'friends', label: 'Friends' }];
    expect(prefixOption(options, 'except-recipient', 'f')).toBe(options[3]);
    expect(prefixOption(options, 'friends', 'FR')).toBe(options[3]);
    expect(prefixOption(options, 'friends', 'f')).toBe(options[0]);
    expect(prefixOption(options, 'everyone', 'o')).toBeUndefined();
  });
});

describe('Dropdown placement', () => {
  const viewport = { left: 0, top: 0, width: 360, height: 640 };
  const field = { left: 240, right: 344, width: 104, top: 120, bottom: 164 };

  it('right-aligns a compact menu and limits the height of a long list', () => {
    const menu = dropdownPlacement(field, viewport, 2000);
    expect(menu.left + menu.width).toBe(field.right);
    expect(menu.top).toBeGreaterThan(field.bottom);
    expect(menu.maxHeight).toBe(318);
  });

  it('opens above a field near the bottom of a scrolling dialog', () => {
    const menu = dropdownPlacement({ ...field, top: 554, bottom: 598 }, viewport, 142);
    expect(menu.top + 142).toBe(549);
    expect(menu.left).toBeGreaterThan(0);
  });

  it('stays within a zoomed, offset viewport with the keyboard visible', () => {
    const bounds = { left: 85, top: 100, width: 195, height: 240 };
    const menu = dropdownPlacement({ ...field, left: 10, width: 334 }, bounds, 1500);
    expect(menu.left).toBeGreaterThan(bounds.left);
    expect(menu.left + menu.width).toBeLessThan(bounds.left + bounds.width);
    expect(menu.top + menu.maxHeight).toBeLessThan(bounds.top + bounds.height);
    expect(menu.maxHeight).toBeGreaterThan(0);
  });
});
