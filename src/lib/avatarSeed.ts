/**
 * The name a person's generated face (ProfileAvatar) is drawn from: the same input gives the same
 * face, so every place that shows a person must seed it the same way. Display name first, then
 * username, then the part of the email before @.
 */
export function avatarSeed(person: { display_name?: string | null; username?: string | null; email?: string | null }): string {
  return person.display_name?.trim() || person.username?.trim() || person.email?.split('@')[0] || 'user';
}
