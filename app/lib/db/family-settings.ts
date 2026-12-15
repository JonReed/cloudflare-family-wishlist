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
