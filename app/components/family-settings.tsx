import { useState } from 'react';
import { useFetcher } from 'react-router';
import type { WishSettings } from '../lib/db/family-settings';
import { Dropdown } from './dropdown';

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
            <Dropdown
              label="Currency"
              key={currency}
              id="family-currency"
              name="currency"
              describedBy="currency-hint"
              defaultValue={currency}
              disabled={isPending}
              required
              searchPlaceholder="Search by code or name"
              options={currencyOptions.map(({ code, name }) => ({
                value: code,
                label: `${code} – ${name}`
              }))}
            />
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
          <Dropdown
            label="Who can hide a gift idea from the person it’s for?"
            id="visibility-editors"
            name="visibilityEditors"
            describedBy="visibility-editors-hint"
            defaultValue={visibilityEditors}
            required
            options={[
              { value: 'creator', label: 'Whoever added it (default)' },
              { value: 'family', label: 'Other family members too' }
            ]}
          />
          <p className="mt-2 text-sm" id="visibility-editors-hint">
            If you add headphones to Sam’s list, Sam sees them by default. This setting decides who
            can hide them or show them again.
          </p>
        </div>
        <div className="min-w-0">
          <Dropdown
            label="Show who added new wishes?"
            id="show-new-creators"
            name="showNewCreators"
            describedBy="show-new-creators-hint"
            defaultValue={showNewCreators}
            required
            options={[
              { value: 'show', label: 'Show names to the family' },
              { value: 'hide', label: 'Hide names' }
            ]}
          />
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
