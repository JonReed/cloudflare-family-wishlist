import { useEffect, useRef, type ReactNode } from 'react';
import { useFetcher, useRevalidator, type FetcherFormProps } from 'react-router';
import { showUnavailableGiftDialog } from '../../public/shared-assets/unavailable-gift-dialog.js';
import { UnavailableGiftDialog } from './unavailable-gift-dialog';

type InPlaceActionResult = {
  error?: string;
  unavailableAction?: string;
};

export type InPlaceActionState = {
  isPending: boolean;
  submittedIntent: string | null;
};

type InPlaceActionFormProps = Omit<FetcherFormProps, 'children'> & {
  actionKey: string;
  showUnavailableDialog?: boolean;
  children: ReactNode | ((state: InPlaceActionState) => ReactNode);
};

/**
 * A progressively enhanced mutation form for small updates that should not
 * change the current page. Without JavaScript, it remains an ordinary form.
 */
export function InPlaceActionForm({
  actionKey,
  children,
  showUnavailableDialog = false,
  ...formProps
}: InPlaceActionFormProps) {
  const fetcher = useFetcher<InPlaceActionResult>({ key: actionKey });
  const { revalidate } = useRevalidator();
  const formRef = useRef<HTMLFormElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const displayedConflict = useRef<InPlaceActionResult>(undefined);
  const result = fetcher.data;
  const canShowDialog =
    showUnavailableDialog &&
    !!result?.unavailableAction &&
    typeof HTMLDialogElement !== 'undefined' &&
    typeof HTMLDialogElement.prototype.showModal === 'function';

  useEffect(() => {
    if (!result?.unavailableAction || displayedConflict.current === result) return;
    const dialog = dialogRef.current;
    const form = formRef.current;
    if (!dialog || !form) return;
    displayedConflict.current = result;
    showUnavailableGiftDialog(dialog, result.unavailableAction, form, revalidate);
  }, [result, revalidate]);

  const submittedIntent = fetcher.formData?.get('intent');
  const state: InPlaceActionState = {
    isPending: fetcher.state !== 'idle',
    submittedIntent: typeof submittedIntent === 'string' ? submittedIntent : null
  };

  return (
    <>
      <fetcher.Form {...formProps} ref={formRef} aria-busy={state.isPending || undefined}>
        {typeof children === 'function' ? children(state) : children}
        {result?.error && !canShowDialog ? (
          <p className="in-place-action-error" role="alert">
            {result.error}
          </p>
        ) : null}
      </fetcher.Form>
      {showUnavailableDialog ? <UnavailableGiftDialog dialogRef={dialogRef} /> : null}
    </>
  );
}
