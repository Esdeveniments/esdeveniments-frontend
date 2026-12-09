/**
 * Drops a leading "Festa Major …" prefix before a ":" / "-" / "–" separator
 * ("Festa Major de Sant Roc: Correfoc" → "Correfoc"). Returns the title as is
 * when it doesn't start with "Festa Major" or nothing meaningful follows.
 */
export const stripFestaTitlePrefix = (title: string): string => {
  const text = title.trim();
  if (!/^festa\s+major\b/i.test(text)) return title;
  // A dash inside a name ("Puig-reig") is no separator: only ":" or a
  // spaced dash ends the "Festa Major de …" part.
  const match = /[:：]\s*|\s+[-–—]\s+/.exec(text);
  if (!match) return title;
  const rest = text.slice(match.index + match[0].length).trim();
  if (rest.replace(/[^\p{L}\p{N}]/gu, "").length < 3) return title;
  return rest.charAt(0).toLocaleUpperCase() + rest.slice(1);
};
