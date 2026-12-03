export function findRoomPeople<Member extends { heroSlot: number }>(members: readonly Member[]): Member[] {
  return members.filter((member) => member.heroSlot === 0);
}

type SheetViewer = { myRole: "GM" | "PLAYER"; myUserId: number; myPersIds: readonly number[]; members: readonly { userId: number; persId: number | null }[] };

/// Майстер веде й чужих героїв своєї кімнати (кидає за них, витрачає комірки), гравець — лише своїх.
export function listSheetPersIds(viewer: SheetViewer): number[] {
  if (viewer.myRole !== "GM") return [...viewer.myPersIds];
  const otherPersIds = viewer.members.flatMap((member) => (member.userId !== viewer.myUserId && member.persId !== null ? [member.persId] : []));
  return [...viewer.myPersIds, ...otherPersIds];
}

/// Чужий чи застарілий ?hero= показує першого доступного героя: лист віддаємо лише тому, хто його веде.
export function findShownHeroPersId(requestedPersId: string | null, sheetPersIds: readonly number[]): number | null {
  const persId = Number(requestedPersId);
  return sheetPersIds.includes(persId) ? persId : (sheetPersIds[0] ?? null);
}

/// Герой без партії грає в усіх.
export function isInActiveParty(partyId: number | null, activePartyId: number | null): boolean {
  return partyId === null || partyId === activePartyId;
}

type PartyMember = { userId: number; role: string; heroSlot: number; partyId: number | null; persId: number | null; pers: unknown };

/// Нульовий слот — це ще й сама людина: майстер, глядач і той, чий інший герой зараз грає, лишаються на екрані без прихованого героя.
export function selectPartyMembers<Member extends PartyMember>(members: readonly Member[], activePartyId: number | null, viewerUserId: number): Member[] {
  const isPlaying = (member: Member) => isInActiveParty(member.partyId, activePartyId);
  const shownUserIds = new Set(members.flatMap((member) => (isPlaying(member) || member.role === "GM" || member.userId === viewerUserId ? [member.userId] : [])));
  return members.flatMap((member) => {
    if (isPlaying(member)) return [member];
    return member.heroSlot === 0 && shownUserIds.has(member.userId) ? [{ ...member, persId: null, pers: null }] : [];
  });
}
