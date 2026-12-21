type WindowMetrics = { width: number; height: number; fontScale: number };

export function welcomeLayout(
  { width, height, fontScale }: WindowMetrics,
  typing: boolean,
  available: number,
) {
  const compact = height < 810 || fontScale > 1.2;
  const short = height < 735;
  // The IME, multiple lines of input and Undo all take up space outside the
  // scroll view. Use the remaining viewport, never an estimated keyboard size.
  if (typing) {
    const room = Math.floor(available) - 12;
    const size = room >= 48 ? Math.min(short ? 94 : 160, Math.floor(width * 0.5), room) : 0;
    return { short, compact, horizontal: false, caption: false, size, padding: size ? 6 : 0 };
  }
  // On short phones with three-button navigation, put the greeting beside
  // the bird. Switch back to a column when larger text needs the whole width.
  const horizontal = short && fontScale <= 1.3;
  const natural = Math.round(
    horizontal
      ? Math.min(122, width * 0.28)
      : Math.min(width * 0.59, Math.max(115, height * 0.398 - (compact ? 161 : 141)), 246),
  );
  const padding = short ? 3 : compact ? 8 : 14;
  // Keep the three targets intact. The measured viewport already excludes
  // system bars, the active composer, feedback and native navigation.
  const controls = short ? 3 * 48 : compact ? 3 * 54 : 3 * 61;
  const heading = horizontal ? 0 : compact ? 100 : 110;
  const gap = short ? 12 : compact ? 18 : 26;
  const room = available - controls - heading - gap - 36 - padding * 2;
  const size = available ? Math.min(natural, Math.max(horizontal ? 76 : 96, room)) : natural;
  return { short, compact, horizontal, caption: true, size, padding };
}
