import { FamilyAdminRequiredError, FamilyMemberInputError } from './family-members';

const currencies = Intl.supportedValuesOf('currency');
const names = new Intl.DisplayNames('en-GB', { type: 'currency' });

export const currencyOptions = currencies.map((code) => ({ code, name: names.of(code) ?? code }));

export async function getFamilyCurrency(db: D1Database): Promise<string> {
  const currency = await db
    .prepare('SELECT currency FROM family_settings WHERE id = 1')
    .first<string>('currency');
  if (!currency) throw new Error('Missing family currency');
  return currency;
}

export async function setFamilyCurrency(db: D1Database, memberId: string, currency: unknown) {
  if (typeof currency !== 'string' || !currencies.includes(currency)) {
    throw new FamilyMemberInputError('Choose a currency from the list.');
  }

  const result = await db
    .prepare(
      `UPDATE family_settings SET currency = ?1
       WHERE id = 1 AND EXISTS (
         SELECT 1 FROM members WHERE id = ?2 AND role = 'admin' AND disabled_at IS NULL
       )`
    )
    .bind(currency, memberId)
    .run();
  if (result.meta.changes !== 1) {
    throw new FamilyAdminRequiredError('Only the family organiser can change the currency.');
  }
  return currency;
}

export type WishSettings = {
  visibilityEditors: 'creator' | 'family';
  showNewCreators: 'show' | 'hide';
};

export async function getFamilySettings(db: D1Database) {
  const settings = await db
    .prepare(
      `SELECT currency, visibility_editors AS visibilityEditors,
       CASE WHEN show_new_creators = 1 THEN 'show' ELSE 'hide' END AS showNewCreators
     FROM family_settings WHERE id = 1`
    )
    .first<WishSettings & { currency: string }>();
  if (!settings) throw new Error('Missing family settings');
  const { currency, ...wishSettings } = settings;
  return { currency, wishSettings };
}

export async function getWishSettings(db: D1Database): Promise<WishSettings> {
  return (await getFamilySettings(db)).wishSettings;
}

export async function setWishSettings(
  db: D1Database,
  memberId: string,
  editors: unknown,
  names: unknown,
  previousEditors: unknown,
  previousNames: unknown
): Promise<WishSettings> {
  if (
    (editors !== 'creator' && editors !== 'family') ||
    (names !== 'show' && names !== 'hide') ||
    (previousEditors !== 'creator' && previousEditors !== 'family') ||
    (previousNames !== 'show' && previousNames !== 'hide')
  ) {
    throw new FamilyMemberInputError('Choose one option for each wish setting.');
  }

  const result = await db
    .prepare(
      `UPDATE family_settings SET visibility_editors = ?1, show_new_creators = ?2
     WHERE id = 1 AND visibility_editors = ?3 AND show_new_creators = ?4
       AND EXISTS (SELECT 1 FROM members WHERE id = ?5 AND role = 'admin' AND disabled_at IS NULL)`
    )
    .bind(
      editors,
      Number(names === 'show'),
      previousEditors,
      Number(previousNames === 'show'),
      memberId
    )
    .run();
  if (result.meta.changes !== 1) {
    throw new FamilyMemberInputError(
      'The wish settings or your access changed. Refresh the page and try again.'
    );
  }
  return { visibilityEditors: editors, showNewCreators: names };
}
