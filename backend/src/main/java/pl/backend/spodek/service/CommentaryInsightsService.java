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

    private static final int MAX_INSIGHTS_POOL = 9;

    private final MatchRepository matchRepository;
    private final LeagueRepository leagueRepository;
    private final AdminService adminService;
    private final LeagueAccessService accessService;
    private final CommentaryInsightsMapper mapper;

    public record HeadToHeadSummary(
            String homeLabel,
            String awayLabel,
            int matches,
            int homeWins,
            int draws,
            int awayWins,
            int homeGoals,
            int awayGoals
    ) {}

    public record InsightsBundle(
            String leagueId,
            String format,
            HeadToHeadSummary headToHead,
            List<InsightEntry> insights
    ) {}

    public record InsightEntry(
            String category,
            String badge,
            String headline,
            String text,
            String tone
    ) {}

    public CommentaryInsightsResponse getCommentaryInsights(
            String leagueId,
            List<String> homePlayerIds,
            List<String> awayPlayerIds
    ) {
        assertCanViewLeague(leagueId);

        List<String> homeIds = sanitizePlayerIds(homePlayerIds);
        List<String> awayIds = sanitizePlayerIds(awayPlayerIds);
        if (homeIds.isEmpty() || awayIds.isEmpty()) {
            return mapper.toResponse(new InsightsBundle(leagueId, "UNKNOWN", null, List.of()));
        }

        String format = (homeIds.size() == 1 && awayIds.size() == 1)
                ? "1v1"
                : (homeIds.size() == 2 && awayIds.size() == 2)
                ? "2v2"
                : homeIds.size() + "v" + awayIds.size();

        Map<String, Player> playersMap = adminService.getPlayersMapForLeague(leagueId);
        boolean isolateByFormat = "1v1".equals(format) || "2v2".equals(format);
        int expectedSideSize = homeIds.size();
        List<Match> finishedMatches = matchRepository.findByLeagueIdAndFinished(leagueId, true).stream()
                .filter(Match::isFinished)
                .filter(m -> !isolateByFormat
                        || (extractSidePlayerIds(m.getHomeSide()).size() == expectedSideSize
                        && extractSidePlayerIds(m.getAwaySide()).size() == expectedSideSize))
                .sorted(Comparator
                        .comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(Match::getId, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();

        HeadToHeadSummary headToHead = buildHeadToHeadSummary(homeIds, awayIds, finishedMatches, playersMap);
        List<ScoredInsight> candidates = new ArrayList<>();

        // 1. Główny bilans H2H (1v1 lub Duet vs Duet)
        if (homeIds.size() == 1 && awayIds.size() == 1) {
            candidates.addAll(buildOneVsOneCandidates(homeIds.get(0), awayIds.get(0), finishedMatches, playersMap));
        } else if (homeIds.size() == 2 && awayIds.size() == 2) {
            candidates.addAll(buildDuoVsDuoCandidates(homeIds, awayIds, finishedMatches, playersMap));
        }

        // 2. Wspólna gra duetów (2v2)
        if (homeIds.size() == 2) {
            ScoredInsight homeDuo = evaluateTeamDuo(homeIds.get(0), homeIds.get(1), "Duet", finishedMatches, playersMap);
            if (homeDuo != null) candidates.add(homeDuo);
        }
        if (awayIds.size() == 2) {
            ScoredInsight awayDuo = evaluateTeamDuo(awayIds.get(0), awayIds.get(1), "Duet", finishedMatches, playersMap);
            if (awayDuo != null) candidates.add(awayDuo);
        }

        // 3. Relacje indywidualne w 2v2 (gracz vs przeciwnik, gracz vs duet)
        if (!(homeIds.size() == 1 && awayIds.size() == 1)) {
            candidates.addAll(buildCrossMatchupCandidates(homeIds, awayIds, finishedMatches, playersMap));
        }

        // 4. Aktualna forma zawodników z ostatnich 5 meczów w lidze (żeby nie wiało nudą)
        candidates.addAll(buildRecentFormCandidates(homeIds, awayIds, finishedMatches, playersMap));

        List<InsightEntry> finalInsights = selectDiverseInsights(candidates, MAX_INSIGHTS_POOL);
        return mapper.toResponse(new InsightsBundle(leagueId, format, headToHead, finalInsights));
    }

    private HeadToHeadSummary buildHeadToHeadSummary(
            List<String> homeIds,
            List<String> awayIds,
            List<Match> finishedMatches,
            Map<String, Player> playersMap
    ) {
        String homeLabel = formatSideLabel(homeIds, playersMap);
        String awayLabel = formatSideLabel(awayIds, playersMap);
        RecordTracker tr = new RecordTracker();

        if (homeIds.size() == 1 && awayIds.size() == 1) {
            String hId = homeIds.get(0);
            String aId = awayIds.get(0);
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
        } else if (homeIds.size() == 2 && awayIds.size() == 2) {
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
        }

        return new HeadToHeadSummary(
                homeLabel,
                awayLabel,
                tr.matches,
                tr.wins,
                tr.draws,
                tr.losses,
                tr.goalsFor,
                tr.goalsAgainst
        );
    }

    private List<ScoredInsight> buildOneVsOneCandidates(
            String hId,
            String aId,
            List<Match> finishedMatches,
            Map<String, Player> playersMap
    ) {
        String hAlias = aliasOf(hId, playersMap);
        String aAlias = aliasOf(aId, playersMap);
        String hBold = bold(hAlias);
        String aBold = bold(aAlias);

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

        List<ScoredInsight> list = new ArrayList<>();
        Set<String> subjects = Set.of(hId, aId);

        if (tr.matches == 0) {
            list.add(new ScoredInsight(95, subjects, new InsightEntry(
                    "DEBUT",
                    "Debiut",
                    "Pierwszy pojedynek",
                    "Debiut rywalizacji — " + hBold + " i " + aBold + " zagrają przeciwko sobie po raz pierwszy w lidze.",
                    "NEUTRAL"
            )));
            return list;
        }

        if (tr.matches == 1) {
            if (tr.wins == 1) {
                list.add(new ScoredInsight(85, Set.of(hId), new InsightEntry(
                        "REMATCH",
                        "Rewanż",
                        "Czas na rewanż",
                        "Czas na rewanż — w jedynym dotychczasowym meczu " + hBold + " pokonał " + aBold
                                + " " + bold(tr.goalsFor + ":" + tr.goalsAgainst) + ".",
                        "POSITIVE"
                )));
            } else if (tr.losses == 1) {
                list.add(new ScoredInsight(85, Set.of(aId), new InsightEntry(
                        "REMATCH",
                        "Rewanż",
                        "Czas na rewanż",
                        "Czas na rewanż — w jedynym dotychczasowym meczu " + aBold + " pokonał " + hBold
                                + " " + bold(tr.goalsAgainst + ":" + tr.goalsFor) + ".",
                        "WARNING"
                )));
            } else {
                list.add(new ScoredInsight(75, subjects, new InsightEntry(
                        "REMATCH",
                        "Bilans",
                        "Remis w pierwszym meczu",
                        "W jedynym dotychczasowym meczu " + hBold + " i " + aBold
                                + " zremisowali " + bold(tr.goalsFor + ":" + tr.goalsAgainst) + ".",
                        "NEUTRAL"
                )));
            }
            return list;
        }

        // Gdy bilans jest nierówny lub jest aktywna seria — dodajemy konkretną puentę (lider zawsze pierwszy)
        if (tr.curWin >= 3) {
            list.add(new ScoredInsight(92, Set.of(hId), new InsightEntry(
                    "H2H_STREAK",
                    "Seria",
                    "Seria wygranych",
                    hBold + " ma serię " + bold(tr.curWin + " wygranych z rzędu") + " przeciwko " + aBold + ".",
                    "POSITIVE"
            )));
        } else if (tr.curLoss >= 3) {
            list.add(new ScoredInsight(92, Set.of(aId), new InsightEntry(
                    "H2H_STREAK",
                    "Seria",
                    "Seria wygranych",
                    aBold + " ma serię " + bold(tr.curLoss + " wygranych z rzędu") + " przeciwko " + hBold + ".",
                    "WARNING"
            )));
        } else if (tr.wins > tr.losses && tr.losses == 0) {
            list.add(new ScoredInsight(88, Set.of(hId), new InsightEntry(
                    "H2H_UNBEATEN",
                    "Bilans",
                    "Niepokonany w parze",
                    hBold + " nie przegrał jeszcze z " + aBold
                            + " (" + bold(tr.wins + " " + pluralWygrane(tr.wins))
                            + (tr.draws > 0 ? ", " + bold(tr.draws + " " + pluralRemisy(tr.draws)) : "") + ").",
                    "POSITIVE"
            )));
        } else if (tr.losses > tr.wins && tr.wins == 0) {
            list.add(new ScoredInsight(88, Set.of(aId), new InsightEntry(
                    "H2H_UNBEATEN",
                    "Bilans",
                    "Niepokonany w parze",
                    aBold + " nie przegrał jeszcze z " + hBold
                            + " (" + bold(tr.losses + " " + pluralWygrane(tr.losses))
                            + (tr.draws > 0 ? ", " + bold(tr.draws + " " + pluralRemisy(tr.draws)) : "") + ").",
                    "WARNING"
            )));
        } else if (tr.wins > tr.losses) {
            list.add(new ScoredInsight(80, Set.of(hId), new InsightEntry(
                    "H2H_LEAD",
                    "Bilans",
                    "Przewaga w bilansie",
                    hBold + " ma patent na " + aBold + " — wygrał "
                            + bold(tr.wins + " z " + tr.matches) + " bezpośrednich starć.",
                    "POSITIVE"
            )));
        } else if (tr.losses > tr.wins) {
            list.add(new ScoredInsight(80, Set.of(aId), new InsightEntry(
                    "H2H_LEAD",
                    "Bilans",
                    "Przewaga w bilansie",
                    aBold + " ma patent na " + hBold + " — wygrał "
                            + bold(tr.losses + " z " + tr.matches) + " bezpośrednich starć.",
                    "WARNING"
            )));
        }

        // Dodatkowa wrzutka o bramkach w ich starciach (żeby była rotacja pod przyciskiem "Inne")
        ScoredInsight goalsInsight = evaluateGoalsPaceInsight(tr, hBold, aBold, subjects);
        if (goalsInsight != null) {
            list.add(goalsInsight);
        }

        return list;
    }

    private List<ScoredInsight> buildDuoVsDuoCandidates(
            List<String> homeIds,
            List<String> awayIds,
            List<Match> finishedMatches,
            Map<String, Player> playersMap
    ) {
        String hBold = bold(aliasOf(homeIds.get(0), playersMap)) + " &amp; " + bold(aliasOf(homeIds.get(1), playersMap));
        String aBold = bold(aliasOf(awayIds.get(0), playersMap)) + " &amp; " + bold(aliasOf(awayIds.get(1), playersMap));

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

        List<ScoredInsight> list = new ArrayList<>();
        Set<String> allFour = new LinkedHashSet<>();
        allFour.addAll(homeIds);
        allFour.addAll(awayIds);

        if (tr.matches == 0) {
            list.add(new ScoredInsight(72, allFour, new InsightEntry(
                    "DUO_DEBUT",
                    "Starcie",
                    "Pierwszy mecz duetów",
                    "Duety " + hBold + " i " + aBold + " zagrają przeciwko sobie po raz pierwszy.",
                    "NEUTRAL"
            )));
            return list;
        }

        if (tr.wins > tr.losses) {
            String text = tr.losses == 0
                    ? "Duet " + hBold + " nie przegrał jeszcze z parą " + aBold
                    + " (" + bold(tr.wins + " " + pluralWygrane(tr.wins)) + ")."
                    : "Duet " + hBold + " prowadzi w starciach z " + aBold
                    + " (" + bold(tr.wins + ":" + tr.losses) + " w meczach).";
            list.add(new ScoredInsight(82, new LinkedHashSet<>(homeIds), new InsightEntry(
                    "DUO_H2H",
                    "H2H Duetów",
                    "Przewaga duetu",
                    text,
                    "POSITIVE"
            )));
        } else if (tr.losses > tr.wins) {
            String text = tr.wins == 0
                    ? "Duet " + aBold + " nie przegrał jeszcze z parą " + hBold
                    + " (" + bold(tr.losses + " " + pluralWygrane(tr.losses)) + ")."
                    : "Duet " + aBold + " prowadzi w starciach z " + hBold
                    + " (" + bold(tr.losses + ":" + tr.wins) + " w meczach).";
            list.add(new ScoredInsight(82, new LinkedHashSet<>(awayIds), new InsightEntry(
                    "DUO_H2H",
                    "H2H Duetów",
                    "Przewaga duetu",
                    text,
                    "WARNING"
            )));
        }

        ScoredInsight goalsInsight = evaluateGoalsPaceInsight(tr, hBold, aBold, allFour);
        if (goalsInsight != null) {
            list.add(goalsInsight);
        }

        return list;
    }

    private ScoredInsight evaluateTeamDuo(
            String p1Id,
            String p2Id,
            String badge,
            List<Match> finishedMatches,
            Map<String, Player> playersMap
    ) {
        String p1Bold = bold(aliasOf(p1Id, playersMap));
        String p2Bold = bold(aliasOf(p2Id, playersMap));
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

        Set<String> subjects = Set.of(p1Id, p2Id);

        if (tr.matches == 0) {
            return new ScoredInsight(86, subjects, new InsightEntry(
                    "TEAM_DUO_DEBUT",
                    "Debiut",
                    "Debiut duetu",
                    "Debiut duetu — " + p1Bold + " i " + p2Bold + " zagrają razem po raz pierwszy w lidze.",
                    "NEUTRAL"
            ));
        }

        if (tr.curWin >= 3) {
            return new ScoredInsight(90, subjects, new InsightEntry(
                    "TEAM_DUO_STREAK",
                    "Duet",
                    "Duet w gazie",
                    "Duet " + p1Bold + " &amp; " + p2Bold + " jest w gazie — ma "
                            + bold(tr.curWin + " wygrane z rzędu") + ".",
                    "POSITIVE"
            ));
        }

        if (tr.matches >= 2 && tr.wins > 0 && tr.losses == 0) {
            return new ScoredInsight(85, subjects, new InsightEntry(
                    "TEAM_DUO_UNBEATEN",
                    "Duet",
                    "Niepokonany duet",
                    p1Bold + " i " + p2Bold + " są jeszcze niepokonani jako duet ("
                            + bold(tr.wins + " " + pluralWygrane(tr.wins))
                            + (tr.draws > 0 ? ", " + bold(tr.draws + " " + pluralRemisy(tr.draws)) : "") + ").",
                    "POSITIVE"
            ));
        }

        if (tr.curLoss >= 3) {
            return new ScoredInsight(83, subjects, new InsightEntry(
                    "TEAM_DUO_SLUMP",
                    "Duet",
                    "Duet szuka przełamania",
                    p1Bold + " i " + p2Bold + " szukają przełamania po "
                            + bold(tr.curLoss + " porażkach z rzędu") + " jako para.",
                    "WARNING"
            ));
        }

        if (tr.matches >= 3 && (double) tr.wins / tr.matches >= 0.65) {
            return new ScoredInsight(78, subjects, new InsightEntry(
                    "TEAM_DUO_STRONG",
                    "Duet",
                    "Zgrany duet",
                    "Zgrany duet: " + p1Bold + " i " + p2Bold + " wygrali "
                            + bold(tr.wins + " z " + tr.matches) + " wspólnych meczów.",
                    "POSITIVE"
            ));
        }

        if (tr.matches >= 3 && (double) tr.losses / tr.matches >= 0.65) {
            return new ScoredInsight(74, subjects, new InsightEntry(
                    "TEAM_DUO_WEAK",
                    "Duet",
                    "Trudny bilans duetu",
                    p1Bold + " i " + p2Bold + " wygrali tylko "
                            + bold(tr.wins + " z " + tr.matches) + " wspólnych meczów.",
                    "WARNING"
            ));
        }

        return null;
    }

    private List<ScoredInsight> buildCrossMatchupCandidates(
            List<String> homeIds,
            List<String> awayIds,
            List<Match> finishedMatches,
            Map<String, Player> playersMap
    ) {
        List<ScoredInsight> list = new ArrayList<>();

        // Gracz vs konkretny rywal po drugiej stronie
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
                if (tr.matches < 3) continue;

                String hBold = bold(aliasOf(hId, playersMap));
                String aBold = bold(aliasOf(aId, playersMap));

                if (tr.curWin >= 3) {
                    list.add(new ScoredInsight(84 + tr.curWin, Set.of(hId), new InsightEntry(
                            "CROSS_H2H",
                            "H2H",
                            "Seria przeciwko rywalowi",
                            hBold + " wygrał " + bold(tr.curWin + " mecze z rzędu") + " przeciwko " + aBold + ".",
                            "POSITIVE"
                    )));
                } else if (tr.curLoss >= 3) {
                    list.add(new ScoredInsight(84 + tr.curLoss, Set.of(aId), new InsightEntry(
                            "CROSS_H2H",
                            "H2H",
                            "Seria przeciwko rywalowi",
                            aBold + " wygrał " + bold(tr.curLoss + " mecze z rzędu") + " przeciwko " + hBold + ".",
                            "WARNING"
                    )));
                } else if ((double) tr.wins / tr.matches >= 0.70) {
                    list.add(new ScoredInsight(76, Set.of(hId), new InsightEntry(
                            "CROSS_H2H",
                            "H2H",
                            "Przewaga nad rywalem",
                            hBold + " wygrał " + bold(tr.wins + " z " + tr.matches) + " meczów przeciwko " + aBold + ".",
                            "POSITIVE"
                    )));
                } else if ((double) tr.losses / tr.matches >= 0.70) {
                    list.add(new ScoredInsight(76, Set.of(aId), new InsightEntry(
                            "CROSS_H2H",
                            "H2H",
                            "Przewaga nad rywalem",
                            aBold + " wygrał " + bold(tr.losses + " z " + tr.matches) + " meczów przeciwko " + hBold + ".",
                            "WARNING"
                    )));
                }
            }
        }

        // Gracz vs duet rywali
        if (awayIds.size() == 2) {
            for (String hId : homeIds) {
                ScoredInsight vsDuo = evaluatePlayerVsDuo(hId, awayIds.get(0), awayIds.get(1), finishedMatches, playersMap);
                if (vsDuo != null) list.add(vsDuo);
            }
        }
        if (homeIds.size() == 2) {
            for (String aId : awayIds) {
                ScoredInsight vsDuo = evaluatePlayerVsDuo(aId, homeIds.get(0), homeIds.get(1), finishedMatches, playersMap);
                if (vsDuo != null) list.add(vsDuo);
            }
        }

        return list;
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
        if (tr.matches < 2) return null;

        String pBold = bold(aliasOf(playerId, playersMap));
        String duoBold = bold(aliasOf(opp1Id, playersMap)) + " &amp; " + bold(aliasOf(opp2Id, playersMap));

        if (tr.wins >= 2 && (double) tr.wins / tr.matches >= 0.70) {
            return new ScoredInsight(79, Set.of(playerId), new InsightEntry(
                    "PLAYER_VS_DUO",
                    "Patent",
                    "Sposób na duet",
                    pBold + " ma sposób na duet " + duoBold + " — wygrał z nimi "
                            + bold(tr.wins + " z " + tr.matches) + " meczów.",
                    "POSITIVE"
            ));
        }

        if (tr.curLoss >= 3) {
            return new ScoredInsight(81, Set.of(opp1Id, opp2Id), new InsightEntry(
                    "PLAYER_VS_DUO",
                    "Klątwa",
                    "Trudny duet dla rywala",
                    "Duet " + duoBold + " to koszmar dla " + pBold + " — pokonał go "
                            + bold(tr.curLoss + " razy z rzędu") + ".",
                    "WARNING"
            ));
        }

        return null;
    }

    private List<ScoredInsight> buildRecentFormCandidates(
            List<String> homeIds,
            List<String> awayIds,
            List<Match> finishedMatches,
            Map<String, Player> playersMap
    ) {
        List<ScoredInsight> list = new ArrayList<>();
        List<String> allPlayers = new ArrayList<>();
        allPlayers.addAll(homeIds);
        allPlayers.addAll(awayIds);

        for (String pid : allPlayers) {
            List<Integer> outcomes = new ArrayList<>(); // 1 = win, 0 = draw, -1 = loss
            for (Match m : finishedMatches) {
                Set<String> hSet = extractSidePlayerIds(m.getHomeSide());
                Set<String> aSet = extractSidePlayerIds(m.getAwaySide());
                int hg = m.getHomeSide() != null ? m.getHomeSide().getGoals() : 0;
                int ag = m.getAwaySide() != null ? m.getAwaySide().getGoals() : 0;

                if (hSet.contains(pid)) {
                    outcomes.add(Integer.compare(hg, ag));
                } else if (aSet.contains(pid)) {
                    outcomes.add(Integer.compare(ag, hg));
                }
            }

            if (outcomes.size() < 4) continue;

            int window = Math.min(5, outcomes.size());
            List<Integer> lastN = outcomes.subList(outcomes.size() - window, outcomes.size());
            long recentWins = lastN.stream().filter(v -> v > 0).count();
            long recentLosses = lastN.stream().filter(v -> v < 0).count();

            String pBold = bold(aliasOf(pid, playersMap));

            if (recentWins >= 4) {
                list.add(new ScoredInsight(75, Set.of(pid), new InsightEntry(
                        "RECENT_FORM",
                        "Forma",
                        "Świetna forma w lidze",
                        pBold + " jest w świetnej formie — wygrał "
                                + bold(recentWins + " z ostatnich " + window) + " meczów w lidze.",
                        "POSITIVE"
                )));
            } else if (recentLosses >= 4) {
                list.add(new ScoredInsight(70, Set.of(pid), new InsightEntry(
                        "RECENT_FORM",
                        "Forma",
                        "Słabsza seria w lidze",
                        pBold + " szuka formy — przegrał "
                                + bold(recentLosses + " z ostatnich " + window) + " meczów w lidze.",
                        "WARNING"
                )));
            }
        }

        return list;
    }

    private ScoredInsight evaluateGoalsPaceInsight(
            RecordTracker tr,
            String leftBold,
            String rightBold,
            Set<String> subjects
    ) {
        if (tr.matches < 2) return null;
        double avgGoals = (double) (tr.goalsFor + tr.goalsAgainst) / tr.matches;
        String formattedAvg = String.format(Locale.US, "%.1f", avgGoals).replace('.', ',');

        if (avgGoals >= 5.5) {
            return new ScoredInsight(68, subjects, new InsightEntry(
                    "GOALS_PACE",
                    "Gole",
                    "Szykuje się strzelanina",
                    "W meczach " + leftBold + " z " + rightBold + " pada średnio "
                            + bold(formattedAvg + " gola") + " — szykuje się strzelanina.",
                    "POSITIVE"
            ));
        }

        if (tr.matches >= 3 && avgGoals <= 2.0) {
            return new ScoredInsight(66, subjects, new InsightEntry(
                    "GOALS_PACE",
                    "Taktyka",
                    "Zamknięte mecze",
                    "Starcia " + leftBold + " z " + rightBold + " to piłkarskie szachy — średnio tylko "
                            + bold(formattedAvg + " gola") + " na mecz.",
                    "NEUTRAL"
            ));
        }

        return null;
    }

    private List<InsightEntry> selectDiverseInsights(List<ScoredInsight> candidates, int maxTotal) {
        if (candidates.isEmpty()) return List.of();

        List<ScoredInsight> sorted = candidates.stream()
                .sorted(Comparator.comparingInt(ScoredInsight::score).reversed())
                .toList();

        // Pierwsza trójka (strona 1) faworyzuje różnorodnych bohaterów, reszta trafia pod przycisk "Inne"
        List<ScoredInsight> ordered = new ArrayList<>();
        Set<String> usedPrimarySubjects = new HashSet<>();
        List<ScoredInsight> deferred = new ArrayList<>();

        for (ScoredInsight item : sorted) {
            boolean overlaps = item.subjects().stream().anyMatch(usedPrimarySubjects::contains);
            if (!overlaps && ordered.size() < 3) {
                ordered.add(item);
                usedPrimarySubjects.addAll(item.subjects());
            } else {
                deferred.add(item);
            }
        }

        ordered.addAll(deferred);
        return ordered.stream()
                .limit(maxTotal)
                .map(ScoredInsight::entry)
                .toList();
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

    private String formatSideLabel(List<String> playerIds, Map<String, Player> playersMap) {
        return playerIds.stream()
                .map(id -> aliasOf(id, playersMap))
                .reduce((a, b) -> a + " & " + b)
                .orElse("");
    }

    private String escapeHtml(String raw) {
        if (raw == null) return "";
        return raw
                .replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;");
    }

    private String bold(String raw) {
        return "<strong>" + escapeHtml(raw) + "</strong>";
    }

    private String pluralWygrane(int n) {
        if (n == 1) return "wygrana";
        int mod10 = n % 10;
        int mod100 = n % 100;
        return (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) ? "wygrane" : "wygranych";
    }

    private String pluralRemisy(int n) {
        if (n == 1) return "remis";
        int mod10 = n % 10;
        int mod100 = n % 100;
        return (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) ? "remisy" : "remisów";
    }

    private record ScoredInsight(int score, Set<String> subjects, InsightEntry entry) {}

    private static final class RecordTracker {
        int matches;
        int wins;
        int draws;
        int losses;
        int goalsFor;
        int goalsAgainst;
        int curWin;
        int curLoss;

        void record(int gf, int ga) {
            matches++;
            goalsFor += Math.max(0, gf);
            goalsAgainst += Math.max(0, ga);
            if (gf > ga) {
                wins++;
                curWin++;
                curLoss = 0;
            } else if (gf == ga) {
                draws++;
                curWin = 0;
                curLoss = 0;
            } else {
                losses++;
                curWin = 0;
                curLoss++;
            }
        }
    }
}