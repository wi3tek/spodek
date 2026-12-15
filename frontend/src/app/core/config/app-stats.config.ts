/**
 * Konfiguracja przypisów statystycznych zawodników.
 * Zmień wartości poniżej, aby zaktualizować daty początkowe zliczania statystyk indywidualnych i samobójów w UI.
 */
export const PLAYER_INDIVIDUAL_STATS_SINCE = '21.07.2026';
export const PLAYER_OWN_GOALS_STATS_SINCE = '01.12.2026';

export function getStatsCutoffFootnote(lang: 'pl' | 'en', includeOwnGoals = true): string {
  if (lang === 'en') {
    return includeOwnGoals
      ? `Individual stats (goals, assists, cards) counted since ${PLAYER_INDIVIDUAL_STATS_SINCE} • Own goals since ${PLAYER_OWN_GOALS_STATS_SINCE}.`
      : `Individual stats (goals, assists, cards) counted since ${PLAYER_INDIVIDUAL_STATS_SINCE}.`;
  }
  return includeOwnGoals
    ? `Statystyki indywidualne (gole, asysty, kartki) liczone od ${PLAYER_INDIVIDUAL_STATS_SINCE} • Samobóje od ${PLAYER_OWN_GOALS_STATS_SINCE}.`
    : `Statystyki indywidualne (gole, asysty, kartki) liczone od ${PLAYER_INDIVIDUAL_STATS_SINCE}.`;
}
