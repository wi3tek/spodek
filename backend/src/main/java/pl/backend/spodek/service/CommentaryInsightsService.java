package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.CommentaryInsightsResponse;
import pl.backend.spodek.mapper.CommentaryInsightsMapper;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.util.*;

@Service
@RequiredArgsConstructor
public class CommentaryInsightsService {

    private final MatchRepository matchRepository;
    private final LeagueRepository leagueRepository;
    private final AdminService adminService;
    private final LeagueAccessService accessService;
    private final CommentaryInsightsMapper mapper;

    public record InsightsBundle(String leagueId, String format, List<InsightEntry> insights) {}

    public record InsightEntry(String category, String badge, String headline, String text, String tone) {}

    public CommentaryInsightsResponse getCommentaryInsights(
            String leagueId,
            List<String> homePlayerIds,
            List<String> awayPlayerIds
    ) {
        assertCanViewLeague(leagueId);

        List<String> homeIds = sanitizePlayerIds(homePlayerIds);
        List<String> awayIds = sanitizePlayerIds(awayPlayerIds);
        if (homeIds.isEmpty() || awayIds.isEmpty()) {
            return mapper.toResponse(new InsightsBundle(leagueId, "UNKNOWN", List.of()));
        }

        String format = (homeIds.size() == 1 && awayIds.size() == 1)
                ? "1v1"
                : (homeIds.size() == 2 && awayIds.size() == 2)
                ? "2v2"
                : homeIds.size() + "v" + awayIds.size();

        Map<String, Player> playersMap = adminService.getPlayersMapForLeague(leagueId);
        List<Match> finishedMatches = matchRepository.findByLeagueIdAndFinished(leagueId, true).stream()
                .filter(Match::isFinished)
                .sorted(Comparator
                        .comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(Match::getId, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();

        List<InsightEntry> insights = new ArrayList<>();

        // a) Wspólny bilans i aktualna seria każdej pary grającej razem (2v2)
        if (homeIds.size() == 2) {
            insights.add(buildTeamDuoInsight(homeIds.get(0), homeIds.get(1), "Duet Gospodarzy", finishedMatches, playersMap));
        }
        if (awayIds.size() == 2) {
            insights.add(buildTeamDuoInsight(awayIds.get(0), awayIds.get(1), "Duet Gości", finishedMatches, playersMap));
        }

        // b) Bezpośredni bilans H2H pary przeciwko parze rywali (2v2)
        if (homeIds.size() == 2 && awayIds.size() == 2) {
            insights.add(buildDuoVsDuoInsight(homeIds, awayIds, finishedMatches, playersMap));
        }

        // c) Bilans indywidualny graczy przeciwko rywalowi lub duetowi rywali (najciekawsze serie / wyraźne przewagi)
        insights.addAll(buildIndividualInsights(homeIds, awayIds, finishedMatches, playersMap));

        return mapper.toResponse(new InsightsBundle(leagueId, format, insights));
    }

    private InsightEntry buildTeamDuoInsight(
            String p1Id,
            String p2Id,
            String badge,
            List<Match> finishedMatches,
            Map<String, Player> playersMap
    ) {
        String p1 = aliasOf(p1Id, playersMap);
        String p2 = aliasOf(p2Id, playersMap);
        RecordTracker tr = new RecordTracker();

        for (Match m : finishedMatches) {
            Set<String> hSet = extractSidePlayerIds(m.getHomeSide());
            Set<String> aSet = extractSidePlayerIds(m.getAwaySide());
            int hg = m.getHomeSide() != null ? m.getHomeSide().getGoals() : 0;
            int ag = m.getAwaySide() != null ? m.getAwaySide().getGoals() : 0;

            if (isExactPair(hSet, p1Id, p2Id)) {
                tr.record(hg, ag);
            } else if (isExactPair(aSet, p1Id, p2Id)) {
                tr.record(ag, hg);
            }
        }

        if (tr.matches == 0) {
            return new InsightEntry(
                    "TEAM_DUO",
                    badge,
                    p1 + " & " + p2 + " — debiut duetu",
                    p1 + " i " + p2 + " zagrają razem w jednej drużynie po raz pierwszy w tej lidze.",
                    "NEUTRAL"
            );
        }

        String record = formatRecord(tr);
        String streak = formatStreakSuffix(tr);
        return new InsightEntry(
                "TEAM_DUO",
                badge,
                p1 + " & " + p2 + ": " + record,
                p1 + " i " + p2 + " razem: " + tr.matches + " " + pluralMecze(tr.matches)
                        + " (" + record + ", bramki " + tr.goalsFor + ":" + tr.goalsAgainst + ")" + streak + ".",
                resolveTone(tr)
        );
    }

    private InsightEntry buildDuoVsDuoInsight(
            List<String> homeIds,
            List<String> awayIds,
            List<Match> finishedMatches,
            Map<String, Player> playersMap
    ) {
        String h1 = aliasOf(homeIds.get(0), playersMap);
        String h2 = aliasOf(homeIds.get(1), playersMap);
        String a1 = aliasOf(awayIds.get(0), playersMap);
        String a2 = aliasOf(awayIds.get(1), playersMap);
        String homeLabel = h1 + " & " + h2;
        String awayLabel = a1 + " & " + a2;

        RecordTracker tr = new RecordTracker();
        for (Match m : finishedMatches) {
            Set<String> hSet = extractSidePlayerIds(m.getHomeSide());
            Set<String> aSet = extractSidePlayerIds(m.getAwaySide());
            int hg = m.getHomeSide() != null ? m.getHomeSide().getGoals() : 0;
            int ag = m.getAwaySide() != null ? m.getAwaySide().getGoals() : 0;

            if (isExactPair(hSet, homeIds.get(0), homeIds.get(1)) && isExactPair(aSet, awayIds.get(0), awayIds.get(1))) {
                tr.record(hg, ag);
            } else if (isExactPair(aSet, homeIds.get(0), homeIds.get(1)) && isExactPair(hSet, awayIds.get(0), awayIds.get(1))) {
                tr.record(ag, hg);
            }
        }

        if (tr.matches == 0) {
            return new InsightEntry(
                    "DUO_H2H",
                    "H2H Duetów",
                    homeLabel + " vs " + awayLabel + " — 1. starcie",
                    "Pierwsze bezpośrednie starcie duetów " + homeLabel + " kontra " + awayLabel + " w tej lidze.",
                    "NEUTRAL"
            );
        }

        String record = formatRecord(tr);
        String streak = formatStreakSuffix(tr);
        return new InsightEntry(
                "DUO_H2H",
                "H2H Duetów",
                homeLabel + " vs " + awayLabel + ": " + record,
                "Bezpośrednio " + homeLabel + " kontra " + awayLabel + ": " + tr.matches + " " + pluralMecze(tr.matches)
                        + " (" + record + ", bramki " + tr.goalsFor + ":" + tr.goalsAgainst + ")" + streak + ".",
                resolveTone(tr)
        );
    }

    private List<InsightEntry> buildIndividualInsights(
            List<String> homeIds,
            List<String> awayIds,
            List<Match> finishedMatches,
            Map<String, Player> playersMap
    ) {
        if (homeIds.size() == 1 && awayIds.size() == 1) {
            String hId = homeIds.get(0);
            String aId = awayIds.get(0);
            String hAlias = aliasOf(hId, playersMap);
            String aAlias = aliasOf(aId, playersMap);

            RecordTracker allFormats = new RecordTracker();
            for (Match m : finishedMatches) {
                Set<String> hSet = extractSidePlayerIds(m.getHomeSide());
                Set<String> aSet = extractSidePlayerIds(m.getAwaySide());
                int hg = m.getHomeSide() != null ? m.getHomeSide().getGoals() : 0;
                int ag = m.getAwaySide() != null ? m.getAwaySide().getGoals() : 0;

                if (hSet.contains(hId) && aSet.contains(aId)) {
                    allFormats.record(hg, ag);
                } else if (aSet.contains(hId) && hSet.contains(aId)) {
                    allFormats.record(ag, hg);
                }
            }

            if (allFormats.matches == 0) {
                return List.of(new InsightEntry(
                        "PLAYER_VS_PLAYER",
                        "H2H 1v1",
                        hAlias + " vs " + aAlias + " — 1. pojedynek",
                        "Pierwszy bezpośredni pojedynek " + hAlias + " kontra " + aAlias + " w tej lidze.",
                        "NEUTRAL"
                ));
            }

            String record = formatRecord(allFormats);
            return List.of(new InsightEntry(
                    "PLAYER_VS_PLAYER",
                    "H2H 1v1",
                    hAlias + " vs " + aAlias + ": " + record,
                    hAlias + " kontra " + aAlias + " w lidze: " + allFormats.matches + " " + pluralMecze(allFormats.matches)
                            + " (" + record + ", bramki " + allFormats.goalsFor + ":" + allFormats.goalsAgainst + ")"
                            + formatStreakSuffix(allFormats) + ".",
                    resolveTone(allFormats)
            ));
        }

        List<ScoredInsight> candidates = new ArrayList<>();

        // Gracz vs konkretny przeciwnik
        for (String hId : homeIds) {
            for (String aId : awayIds) {
                RecordTracker tr = new RecordTracker();
                for (Match m : finishedMatches) {
                    Set<String> hSet = extractSidePlayerIds(m.getHomeSide());
                    Set<String> aSet = extractSidePlayerIds(m.getAwaySide());
                    int hg = m.getHomeSide() != null ? m.getHomeSide().getGoals() : 0;
                    int ag = m.getAwaySide() != null ? m.getAwaySide().getGoals() : 0;

                    if (hSet.contains(hId) && aSet.contains(aId)) {
                        tr.record(hg, ag);
                    } else if (aSet.contains(hId) && hSet.contains(aId)) {
                        tr.record(ag, hg);
                    }
                }
                int score = scoreMatchup(tr, false);
                if (score >= 25) {
                    String hAlias = aliasOf(hId, playersMap);
                    String aAlias = aliasOf(aId, playersMap);
                    String record = formatRecord(tr);
                    String badge = (tr.curWin >= 3 || tr.curLoss >= 3) ? "Seria H2H" : "Przewaga H2H";
                    candidates.add(new ScoredInsight(score, new InsightEntry(
                            "PLAYER_VS_PLAYER",
                            badge,
                            hAlias + " vs " + aAlias + ": " + record,
                            "Indywidualnie " + hAlias + " przeciwko " + aAlias + ": " + tr.matches + " " + pluralMecze(tr.matches)
                                    + " (" + record + ", bramki " + tr.goalsFor + ":" + tr.goalsAgainst + ")"
                                    + formatStreakSuffix(tr) + ".",
                            resolveTone(tr)
                    )));
                }
            }
        }

        // Gracz vs duet rywali
        if (awayIds.size() == 2) {
            for (String hId : homeIds) {
                ScoredInsight vsDuo = evaluatePlayerVsDuo(hId, awayIds.get(0), awayIds.get(1), finishedMatches, playersMap);
                if (vsDuo != null) candidates.add(vsDuo);
            }
        }
        if (homeIds.size() == 2) {
            for (String aId : awayIds) {
                ScoredInsight vsDuo = evaluatePlayerVsDuo(aId, homeIds.get(0), homeIds.get(1), finishedMatches, playersMap);
                if (vsDuo != null) candidates.add(vsDuo);
            }
        }

        return candidates.stream()
                .sorted(Comparator.comparingInt(ScoredInsight::score).reversed())
                .limit(3)
                .map(ScoredInsight::entry)
                .toList();
    }

    private ScoredInsight evaluatePlayerVsDuo(
            String playerId,
            String opp1Id,
            String opp2Id,
            List<Match> finishedMatches,
            Map<String, Player> playersMap
    ) {
        RecordTracker tr = new RecordTracker();
        for (Match m : finishedMatches) {
            Set<String> hSet = extractSidePlayerIds(m.getHomeSide());
            Set<String> aSet = extractSidePlayerIds(m.getAwaySide());
            int hg = m.getHomeSide() != null ? m.getHomeSide().getGoals() : 0;
            int ag = m.getAwaySide() != null ? m.getAwaySide().getGoals() : 0;

            if (hSet.contains(playerId) && isExactPair(aSet, opp1Id, opp2Id)) {
                tr.record(hg, ag);
            } else if (aSet.contains(playerId) && isExactPair(hSet, opp1Id, opp2Id)) {
                tr.record(ag, hg);
            }
        }
        int score = scoreMatchup(tr, true);
        if (score < 25) {
            return null;
        }
        String pAlias = aliasOf(playerId, playersMap);
        String duoLabel = aliasOf(opp1Id, playersMap) + " & " + aliasOf(opp2Id, playersMap);
        String record = formatRecord(tr);
        return new ScoredInsight(score, new InsightEntry(
                "PLAYER_VS_DUO",
                "Gracz vs Duet",
                pAlias + " vs " + duoLabel + ": " + record,
                pAlias + " przeciwko duetowi " + duoLabel + ": " + tr.matches + " " + pluralMecze(tr.matches)
                        + " (" + record + ", bramki " + tr.goalsFor + ":" + tr.goalsAgainst + ")"
                        + formatStreakSuffix(tr) + ".",
                resolveTone(tr)
        ));
    }

    private int scoreMatchup(RecordTracker tr, boolean isVsDuo) {
        if (tr.matches < 2) {
            return 0;
        }
        int score = 0;
        if (tr.curWin >= 3) score += 42 + tr.curWin * 6;
        else if (tr.curLoss >= 3) score += 42 + tr.curLoss * 6;
        else if (tr.curUnbeaten >= 4) score += 30 + tr.curUnbeaten * 4;
        else if (tr.curWinless >= 4) score += 30 + tr.curWinless * 4;
        else if (tr.curWin == 2 || tr.curLoss == 2) score += 16;

        double winRate = (double) tr.wins / tr.matches;
        double lossRate = (double) tr.losses / tr.matches;
        if (tr.matches >= 3 && (winRate >= 0.65 || lossRate >= 0.65)) {
            score += 28 + (int) Math.round(Math.abs(winRate - 0.5) * 45);
        } else if (isVsDuo && tr.matches == 2 && (tr.wins == 2 || tr.losses == 2)) {
            score += 12;
        }

        if (score > 0) {
            score += Math.min(tr.matches, 8) + (isVsDuo ? 4 : 0);
        }
        return score;
    }

    private void assertCanViewLeague(String leagueId) {
        League league = leagueRepository.findById(leagueId)
                .orElseThrow(() -> new NoSuchElementException("Liga nie istnieje: " + leagueId));
        AppUser currentUser = null;
        try {
            currentUser = accessService.getCurrentUser();
        } catch (Exception ignored) {
        }
        boolean canView = currentUser != null
                ? accessService.canViewLeague(
                currentUser,
                league,
                accessService.getMemberLeagueIds(currentUser.getId()),
                accessService.getEditorLeagueIds(currentUser.getId()))
                : League.VISIBILITY_PUBLIC.equalsIgnoreCase(league.getEffectiveVisibility());
        if (!canView) {
            throw new AccessDeniedException("Brak dostępu do tej ligi");
        }
    }

    private List<String> sanitizePlayerIds(List<String> rawIds) {
        if (rawIds == null || rawIds.isEmpty()) {
            return List.of();
        }
        Set<String> unique = new LinkedHashSet<>();
        for (String id : rawIds) {
            if (id != null && !id.isBlank()) {
                unique.add(id.trim());
            }
        }
        return List.copyOf(unique);
    }

    private Set<String> extractSidePlayerIds(Match.MatchSide side) {
        if (side == null || side.getPlayers() == null || side.getPlayers().isEmpty()) {
            return Set.of();
        }
        Set<String> ids = new LinkedHashSet<>();
        for (Match.PlayerStats ps : side.getPlayers()) {
            if (ps != null && ps.getPlayerId() != null && !ps.getPlayerId().isBlank()) {
                ids.add(ps.getPlayerId());
            }
        }
        return ids;
    }

    private boolean isExactPair(Set<String> sideIds, String p1, String p2) {
        return sideIds.size() == 2 && sideIds.contains(p1) && sideIds.contains(p2);
    }

    private String aliasOf(String playerId, Map<String, Player> playersMap) {
        Player p = playersMap.get(playerId);
        return (p != null && p.getAlias() != null && !p.getAlias().isBlank()) ? p.getAlias() : "Gracz";
    }

    private String formatRecord(RecordTracker tr) {
        return tr.wins + "Z–" + tr.draws + "R–" + tr.losses + "P";
    }

    private String formatStreakSuffix(RecordTracker tr) {
        if (tr.curWin >= 2) {
            return " — seria " + tr.curWin + " wygranych z rzędu";
        }
        if (tr.curLoss >= 2) {
            return " — seria " + tr.curLoss + " porażek z rzędu";
        }
        if (tr.curUnbeaten >= 3) {
            return " — " + tr.curUnbeaten + " " + pluralMecze(tr.curUnbeaten) + " bez porażki";
        }
        if (tr.curWinless >= 3) {
            return " — " + tr.curWinless + " " + pluralMecze(tr.curWinless) + " bez wygranej";
        }
        if (tr.curDraw >= 2) {
            return " — " + tr.curDraw + " " + pluralRemisy(tr.curDraw) + " z rzędu";
        }
        if (tr.matches == 1) {
            if (tr.wins == 1) return " — wygrana w jedynym meczu";
            if (tr.losses == 1) return " — porażka w jedynym meczu";
            return " — remis w jedynym meczu";
        }
        return "";
    }

    private String resolveTone(RecordTracker tr) {
        if (tr.curWin >= 2 || tr.curUnbeaten >= 3 || tr.wins > tr.losses) {
            return "POSITIVE";
        }
        if (tr.curLoss >= 2 || tr.curWinless >= 3 || tr.losses > tr.wins) {
            return "WARNING";
        }
        return "NEUTRAL";
    }

    private String pluralMecze(int n) {
        int mod10 = n % 10;
        int mod100 = n % 100;
        return (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) ? "mecze" : "meczów";
    }

    private String pluralRemisy(int n) {
        int mod10 = n % 10;
        int mod100 = n % 100;
        return (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) ? "remisy" : "remisów";
    }

    private record ScoredInsight(int score, InsightEntry entry) {}

    private static final class RecordTracker {
        int matches;
        int wins;
        int draws;
        int losses;
        int goalsFor;
        int goalsAgainst;
        int curWin;
        int curDraw;
        int curLoss;
        int curUnbeaten;
        int curWinless;

        void record(int gf, int ga) {
            matches++;
            goalsFor += Math.max(0, gf);
            goalsAgainst += Math.max(0, ga);
            if (gf > ga) {
                wins++;
                curWin++;
                curDraw = 0;
                curLoss = 0;
                curUnbeaten++;
                curWinless = 0;
            } else if (gf == ga) {
                draws++;
                curWin = 0;
                curDraw++;
                curLoss = 0;
                curUnbeaten++;
                curWinless++;
            } else {
                losses++;
                curWin = 0;
                curDraw = 0;
                curLoss++;
                curUnbeaten = 0;
                curWinless++;
            }
        }
    }
}