import { Form } from 'react-router';

export function FamilyMemberRemoval({
  displayName,
  memberId,
  invitationId
}: {
  displayName: string;
  memberId: string;
  invitationId?: string;
}) {
  return (
    <details className="family-remove-access">
      <summary>Remove access</summary>
      <div className="family-remove-access-body">
        <p>
          <strong>{displayName}</strong> will no longer be able to sign in. Their wishlist and
          wishes will be kept, but hidden from everyone until you add them again. Everyone will be
          signed out so the change takes effect.
        </p>
        <Form method="post">
          <input type="hidden" name="intent" value="remove-member" />
          <input type="hidden" name="memberId" value={memberId} />
          {invitationId ? <input type="hidden" name="invitationId" value={invitationId} /> : null}
          <button type="submit" className="button-danger">
            Yes, remove their access
          </button>
        </Form>
      </div>
    </details>
  );
}
