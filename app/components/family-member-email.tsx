import { Form } from 'react-router';

import type { WaitingFamilyMember } from '../lib/db/family-members';

export type EmailCorrectionError = { correctionError: string; newEmail: string };

export function FamilyMemberEmail({
  person,
  correction
}: {
  person: WaitingFamilyMember;
  correction?: EmailCorrectionError;
}) {
  return (
    <details
      id={`invitation-${person.id}`}
      className="family-remove-access family-correct-email"
      open={correction ? true : undefined}
    >
      <summary>Correct email</summary>
      <Form
        method="post"
        action={`/family#invitation-${person.id}`}
        className="family-remove-access-body"
      >
        <input type="hidden" name="intent" value="correct-email" />
        <input type="hidden" name="invitationId" value={person.id} />
        <p>
          {person.displayName} will keep their wishlist. Only the new email will work for sign-in.
        </p>
        <label className="form-label" htmlFor={`correct-email-${person.id}`}>
          Sign-in email
        </label>
        <input
          id={`correct-email-${person.id}`}
          name="newEmail"
          type="email"
          required
          className="form-control"
          autoComplete="off"
          maxLength={254}
          defaultValue={correction?.newEmail ?? person.email}
          aria-invalid={correction ? true : undefined}
          aria-describedby={correction ? `email-error-${person.id}` : undefined}
        />
        {correction ? (
          <p id={`email-error-${person.id}`} role="alert">
            {correction.correctionError}
          </p>
        ) : null}
        <button className="button-primary" type="submit">
          Save email
        </button>
      </Form>
    </details>
  );
}
