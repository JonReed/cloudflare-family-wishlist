import { useState } from 'react';
import { useFetcher } from 'react-router';
import type { WishSettings } from '../lib/db/family-settings';

type WishSettingsResult = { savedWishes?: WishSettings; error?: string };

type SettingsResult = { savedCurrency?: string; error?: string };

export function FamilySettings({
  currency,
  currencyOptions,
  wishSettings,
  wishResult,
  serverResult
}: {
  currency: string;
  currencyOptions: { code: string; name: string }[];
  wishSettings: WishSettings;
  wishResult?: WishSettingsResult;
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
      <WishSettingsForm settings={wishSettings} serverResult={wishResult} />
    </section>
  );
}

function WishSettingsForm({
  settings,
  serverResult
}: {
  settings: WishSettings;
  serverResult?: WishSettingsResult;
}) {
  const fetcher = useFetcher<WishSettingsResult>();
  const [dismissed, setDismissed] = useState(false);
  const pending = fetcher.state !== 'idle';
  const result = pending ? undefined : (fetcher.data ?? (dismissed ? undefined : serverResult));
  const { visibilityEditors, showNewCreators } = settings;

  return (
    <fetcher.Form
      method="post"
      action="/family#family-settings"
      className="mt-5 border-t border-[color:var(--line)] pt-5"
      aria-busy={pending || undefined}
      onChange={() => {
        setDismissed(true);
        if (!pending && fetcher.data) fetcher.reset();
      }}
      onSubmit={(event) => {
        if (pending) event.preventDefault();
        setDismissed(true);
      }}
    >
      <input type="hidden" name="intent" value="save-wish-settings" />
      <input type="hidden" name="previousEditors" value={visibilityEditors} />
      <input type="hidden" name="previousNames" value={showNewCreators} />
      <fieldset
        disabled={pending}
        key={visibilityEditors + showNewCreators}
        className="grid min-w-0 gap-5 md:grid-cols-2"
      >
        <div className="min-w-0">
          <label className="form-label" htmlFor="visibility-editors">
            Who can change who sees a gift idea?
          </label>
          <select
            id="visibility-editors"
            name="visibilityEditors"
            className="form-control"
            aria-describedby="visibility-editors-hint"
            defaultValue={visibilityEditors}
            required
          >
            <option value="creator">Only the person who added it</option>
            <option value="family">Other gift-givers too</option>
          </select>
          <p className="mt-2 text-sm" id="visibility-editors-hint">
            Other gift-givers could reveal a surprise to the recipient and anyone with a sharing
            link. Ideas set to <strong>Only you</strong> stay private.
          </p>
        </div>
        <div className="min-w-0">
          <label className="form-label" htmlFor="show-new-creators">
            Show who added new wishes?
          </label>
          <select
            id="show-new-creators"
            name="showNewCreators"
            className="form-control"
            aria-describedby="show-new-creators-hint"
            defaultValue={showNewCreators}
            required
          >
            <option value="show">Show names to the family</option>
            <option value="hide">Hide names</option>
          </select>
          <p className="mt-2 text-sm" id="show-new-creators-hint">
            This applies to wishes added from now on. Existing labels stay as they are. Sharing
            links never show who added a wish.
          </p>
        </div>
      </fieldset>
      <button type="submit" className="button-primary mt-4" aria-disabled={pending || undefined}>
        {pending ? 'Saving…' : 'Save wish settings'}
      </button>
      <p role="status" className="mutation-submit-status">
        {result?.savedWishes?.visibilityEditors === visibilityEditors &&
        result.savedWishes.showNewCreators === showNewCreators
          ? 'Wish settings saved.'
          : ''}
      </p>
      {result?.error ? (
        <p role="alert" className="in-place-action-error">
          {result.error}
        </p>
      ) : null}
    </fetcher.Form>
  );
}
