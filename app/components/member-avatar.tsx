import { avatarInitials } from '../lib/avatar-initials';
import type { FamilyPerson } from '../lib/db/family-members';

export function FamilyPersonAvatar({ person }: { person: FamilyPerson }) {
  if (person.status === 'joined' || person.status === 'waiting') {
    const id = person.status === 'joined' ? person.id : person.memberId;
    if (id)
      return (
        <MemberAvatar
          member={{ id, displayName: person.displayName, avatarVersion: person.avatarVersion }}
          lazy
        />
      );
  }
  return (
    <span className="family-person-initial" aria-hidden="true">
      {avatarInitials(person.displayName)}
    </span>
  );
}

export function MemberAvatar({
  member,
  lazy = false,
  large = false
}: {
  member: { id: string; displayName: string; avatarVersion?: string };
  lazy?: boolean;
  large?: boolean;
}) {
  const query = new URLSearchParams({ initials: avatarInitials(member.displayName) });
  if (member.avatarVersion) query.set('v', member.avatarVersion);
  return (
    <img
      className={large ? 'member-avatar member-avatar-large' : 'member-avatar'}
      src={`/avatar/${encodeURIComponent(member.id)}?${query.toString()}`}
      loading={lazy ? 'lazy' : undefined}
      width={large ? 80 : 40}
      height={large ? 80 : 40}
      alt=""
      decoding="async"
      referrerPolicy="no-referrer"
    />
  );
}
