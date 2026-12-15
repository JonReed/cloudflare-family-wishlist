import { useState } from 'react';
import { useFetcher } from 'react-router';

type SettingsResult = { savedCurrency?: string; error?: string };

export function FamilySettings({
  currency,
  currencyOptions,
  serverResult
}: {
  currency: string;
  currencyOptions: { code: string; name: string }[];
  serverResult?: SettingsResult;
}) {
  const fetcher = useFetcher<SettingsResult>();
  const [dismissed, setDismissed] = useState(false);
  const isPending = fetcher.state !== 'idle';
  const result = isPending ? undefined : (fetcher.data ?? (dismissed ? undefined : serverResult));

  return (
    <section
      id="family-settings"
      className="profile-shares"
      aria-labelledby="family-settings-title"
      tabIndex={-1}
    >
      <div className="profile-shares-heading">
        <h2 id="family-settings-title">Family settings</h2>
        <p id="currency-hint">
          Choose a currency for new prices across all wishlists. Saved prices keep their original
          currency.
        </p>
      </div>
      <fetcher.Form
        method="post"
        action="/family#family-settings"
        className="mt-5"
        aria-busy={isPending || undefined}
        onChange={() => {
          setDismissed(true);
          if (!isPending && fetcher.data) fetcher.reset();
        }}
        onSubmit={(event) => {
          // Keep keyboard focus on Save while blocking repeated submissions.
          if (isPending) event.preventDefault();
          setDismissed(true);
        }}
      >
        <input type="hidden" name="intent" value="save-family-settings" />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 sm:w-96">
            <label className="form-label" htmlFor="family-currency">
              Currency
            </label>
            <select
              key={currency}
              id="family-currency"
              name="currency"
              className="form-control"
              aria-describedby="currency-hint"
              defaultValue={currency}
              disabled={isPending}
              required
            >
              {currencyOptions.map(({ code, name }) => (
                <option key={code} value={code}>
                  {code} – {name}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="button-primary" aria-disabled={isPending || undefined}>
            {isPending ? 'Saving…' : 'Save currency'}
          </button>
        </div>
        <p role="status" className="mutation-submit-status">
          {result?.savedCurrency === currency ? `New prices will use ${currency}.` : ''}
        </p>
        {result?.error ? (
          <p role="alert" className="in-place-action-error">
            {result.error}
          </p>
        ) : null}
      </fetcher.Form>
    </section>
  );
}
