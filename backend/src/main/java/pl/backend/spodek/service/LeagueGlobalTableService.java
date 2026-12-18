package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.GlobalLeagueTableDto.GlobalLeagueTableResponse;
import pl.backend.spodek.dto.GlobalLeagueTableDto.GlobalTableEntry;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.PlayerRatingHistory;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.rating.config.RatingProperties;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRatingHistoryRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.LeagueAccessService;
import pl.backend.spodek.service.stats.StatsCutoffConstants;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class LeagueGlobalTableService {

    private static final String FORMAT_ONE_VS_ONE = "ONE_VS_ONE";
    private static final String FORMAT_TWO_VS_TWO = "TWO_VS_TWO";
    private static final String ALL_KEY = "ALL";
    private static final List<String> FORMAT_ORDER = List.of(FORMAT_TWO_VS_TWO, FORMAT_ONE_VS_ONE);

    private final LeagueAccessService accessService;
    private final SeasonRepository seasonRepository;
    private final MatchRepository matchRepository;
    private final PlayerRepository playerRepository;
    private final UserRepository userRepository;
    private final PlayerRatingHistoryRepository ratingHistoryRepository;
    private final LeaguePlayerAliasService leaguePlayerAliasService;

    @Cacheable(value = "leagueGlobalTable", key = "#leagueId")
    public GlobalLeagueTableResponse getGlobalTable(String leagueId) {
        League league = accessService.getLeagueOrThrow(leagueId);
        boolean playerEloEnabled = league.getEffectiveSportType().isPlayerEloEnabled();

        List<Season> seasons = seasonRepository.findByLeagueId(leagueId);
        Map<String, String> seasonTypeById = new HashMap<>();
        Map<String, String> seasonFormatById = new HashMap<>();
        for (Season s : seasons) {
            if (s.getId() != null) {
                seasonTypeById.put(s.getId(), s.isCup() ? Season.COMPETITION_TYPE_CUP : Season.COMPETITION_TYPE_SEASON);
                seasonFormatById.put(s.getId(), s.getEffectiveMatchFormat().name());
            }
        }

        List<Match> finishedMatches = matchRepository.findByLeagueIdAndFinished(leagueId, true);
        List<Match> liveMatches = matchRepository.findByLeagueIdAndFinished(leagueId, false);

        Set<String> livePlayerIds = new LinkedHashSet<>();
        for (Match liveMatch : liveMatches) {
            collectPlayerIds(liveMatch, livePlayerIds);
        }

        Set<String> allPlayerIds = new LinkedHashSet<>(league.getRosterPlayerIdsSafe());
        allPlayerIds.addAll(livePlayerIds);
        for (Match match : finishedMatches) {
            collectPlayerIds(match, allPlayerIds);
        }

        Map<String, Player> playersById = allPlayerIds.isEmpty()
                ? Map.of()
                : playerRepository.findAllById(allPlayerIds).stream()
                .collect(Collectors.toMap(Player::getId, p -> p, (a, b) -> a));

        Set<String> managerIds = playersById.values().stream()
                .map(Player::getManagedByUserId)
                .filter(id -> id != null && !id.isBlank())
                .collect(Collectors.toSet());
        Map<String, String> managerAliases = managerIds.isEmpty()
                ? Map.of()
                : userRepository.findAllById(managerIds).stream()
                .collect(Collectors.toMap(AppUser::getId, u -> Objects.toString(u.getName(), ""), (a, b) -> a));

        Map<String, String> leagueAliases = leaguePlayerAliasService.getAliases(leagueId);

        Map<String, Map<String, PlayerRatingHistory>> latestRatingByFormatAndPlayer = new HashMap<>();
        Map<String, Map<String, Integer>> matchesCountByFormatAndPlayer = new HashMap<>();
        for (PlayerRatingHistory rh : ratingHistoryRepository.findByLeagueIdOrderByLastMatchAtAsc(leagueId)) {
            if (rh.getPlayerId() != null) {
                String fmtKey = rh.getEffectiveMatchFormat();
                latestRatingByFormatAndPlayer
                        .computeIfAbsent(fmtKey, k -> new HashMap<>())
                        .put(rh.getPlayerId(), rh);
                matchesCountByFormatAndPlayer
                        .computeIfAbsent(fmtKey, k -> new HashMap<>())
                        .merge(rh.getPlayerId(), 1, Integer::sum);
            }
        }

        Map<String, Set<String>> presentFormatsByComp = new HashMap<>();
        presentFormatsByComp.put(Season.COMPETITION_TYPE_SEASON, new LinkedHashSet<>());
        presentFormatsByComp.put(Season.COMPETITION_TYPE_CUP, new LinkedHashSet<>());
        presentFormatsByComp.put(ALL_KEY, new LinkedHashSet<>());

        boolean hasCupMatches = false;
        for (Match match : finishedMatches) {
            String compType = resolveMatchCompetitionType(match, seasonTypeById);
            String fmt = resolveMatchFormat(match, seasonFormatById);
            presentFormatsByComp.computeIfAbsent(compType, k -> new LinkedHashSet<>()).add(fmt);
            presentFormatsByComp.get(ALL_KEY).add(fmt);
            if (Season.COMPETITION_TYPE_CUP.equals(compType)) {
                hasCupMatches = true;
            }
        }

        List<String> availableCompetitionTypes = hasCupMatches
                ? List.of(Season.COMPETITION_TYPE_SEASON, Season.COMPETITION_TYPE_CUP, ALL_KEY)
                : List.of(Season.COMPETITION_TYPE_SEASON);

        Map<String, List<String>> formatsByCompetitionType = new LinkedHashMap<>();
        for (String compType : availableCompetitionTypes) {
            Set<String> present = presentFormatsByComp.getOrDefault(compType, Set.of());
            List<String> ordered = FORMAT_ORDER.stream()
                    .filter(present::contains)
                    .collect(Collectors.toCollection(ArrayList::new));
            if (ordered.isEmpty()) {
                ordered.add(FORMAT_TWO_VS_TWO);
            }
            formatsByCompetitionType.put(compType, List.copyOf(ordered));
        }

        Map<String, Map<String, PlayerAccumulator>> buckets = new LinkedHashMap<>();
        for (String compType : availableCompetitionTypes) {
            for (String fmt : formatsByCompetitionType.get(compType)) {
                String bucketKey = compType + ":" + fmt;
                Map<String, PlayerAccumulator> accMap = new LinkedHashMap<>();
                for (String pid : allPlayerIds) {
                    accMap.put(pid, new PlayerAccumulator());
                }
                buckets.put(bucketKey, accMap);
            }
        }

        for (Match match : finishedMatches) {
            String compType = resolveMatchCompetitionType(match, seasonTypeById);
            String fmt = resolveMatchFormat(match, seasonFormatById);

            Set<String> targetKeys = new LinkedHashSet<>();
            targetKeys.add(compType + ":" + fmt);
            if (hasCupMatches) {
                targetKeys.add(ALL_KEY + ":" + fmt);
            }

            for (String key : targetKeys) {
                Map<String, PlayerAccumulator> accMap = buckets.get(key);
                if (accMap != null) {
                    accumulateMatch(accMap, match);
                }
            }
        }

        Map<String, List<GlobalTableEntry>> tables = new LinkedHashMap<>();
        for (Map.Entry<String, Map<String, PlayerAccumulator>> bucketEntry : buckets.entrySet()) {
            String bucketKey = bucketEntry.getKey();
            String fmtPart = bucketKey.substring(bucketKey.indexOf(':') + 1);
            Map<String, PlayerRatingHistory> formatRatings =
                    latestRatingByFormatAndPlayer.getOrDefault(fmtPart, Map.of());
            Map<String, Integer> formatMatchesCount =
                    matchesCountByFormatAndPlayer.getOrDefault(fmtPart, Map.of());
            List<GlobalTableEntry> entries = buildEntries(
                    bucketEntry.getValue(),
                    playersById,
                    leagueAliases,
                    managerAliases,
                    formatRatings,
                    formatMatchesCount,
                    playerEloEnabled
            );
            tables.put(bucketKey, entries);
        }

        return new GlobalLeagueTableResponse(
                availableCompetitionTypes,
                formatsByCompetitionType,
                Set.copyOf(livePlayerIds),
                playerEloEnabled,
                tables
        );
    }

    private List<GlobalTableEntry> buildEntries(
            Map<String, PlayerAccumulator> accMap,
            Map<String, Player> playersById,
            Map<String, String> leagueAliases,
            Map<String, String> managerAliases,
            Map<String, PlayerRatingHistory> latestRatingByPlayer,
            Map<String, Integer> formatMatchesCountByPlayer,
            boolean sortByElo
    ) {
        List<GlobalTableEntry> list = new ArrayList<>(accMap.size());

        for (Map.Entry<String, PlayerAccumulator> entry : accMap.entrySet()) {
            String pid = entry.getKey();
            Player player = playersById.get(pid);
            if (player == null) {
                continue;
            }
            PlayerAccumulator acc = entry.getValue();
            int points = acc.wins * 3 + acc.draws;
            BigDecimal winRatio = acc.matchesPlayed > 0
                    ? BigDecimal.valueOf(points).divide(BigDecimal.valueOf(acc.matchesPlayed), 2, RoundingMode.HALF_UP)
                    : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
            int goalDifference = acc.goalsScored - acc.goalsLost;

            PlayerRatingHistory latestRating = latestRatingByPlayer.get(pid);
            BigDecimal currentElo = latestRating != null && latestRating.getRatingAfter() != null
                    ? latestRating.getRatingAfter()
                    : BigDecimal.valueOf(1000);
            BigDecimal eloDiff = latestRating != null && latestRating.getRatingDifference() != null
                    ? latestRating.getRatingDifference()
                    : BigDecimal.ZERO;
            int matchesInFormat = formatMatchesCountByPlayer.getOrDefault(pid, 0);
            boolean eloProvisional = matchesInFormat < RatingProperties.DEFAULT_PROVISIONAL_THRESHOLD;

            String userId = player.getUserId();
            boolean verifiedAccount = userId != null && !userId.isBlank();
            boolean guest = !verifiedAccount;
            String managerId = player.getManagedByUserId();
            String managedByAlias = (managerId != null && !managerId.isBlank())
                    ? managerAliases.get(managerId)
                    : null;

            String effectiveAlias = leagueAliases.getOrDefault(
                    pid,
                    player.getAlias() != null ? player.getAlias() : "Nieznany"
            );

            list.add(new GlobalTableEntry(
                    pid,
                    effectiveAlias,
                    player.getImageUrl(),
                    verifiedAccount,
                    guest,
                    managedByAlias,
                    acc.matchesPlayed,
                    acc.wins,
                    acc.draws,
                    acc.losses,
                    acc.individualGoals,
                    acc.assists,
                    acc.ownGoals,
                    acc.goalsScored,
                    acc.goalsLost,
                    goalDifference,
                    acc.yellowCards,
                    acc.redCards,
                    points,
                    winRatio,
                    currentElo,
                    eloDiff,
                    matchesInFormat,
                    eloProvisional,
                    acc.matchesSinceIndividualStats,
                    acc.matchesSinceOwnGoalsStats
            ));
        }

        Comparator<GlobalTableEntry> performanceComparator = Comparator
                .comparing(GlobalTableEntry::winRatio, Comparator.reverseOrder())
                .thenComparing(Comparator.comparingInt(GlobalTableEntry::points).reversed())
                .thenComparing(Comparator.comparingInt(GlobalTableEntry::goalDifference).reversed())
                .thenComparing(Comparator.comparingInt(GlobalTableEntry::goalsScored).reversed())
                .thenComparing(e -> e.alias() != null ? e.alias() : "", String.CASE_INSENSITIVE_ORDER);

        Comparator<GlobalTableEntry> primaryComparator = sortByElo
                ? Comparator.comparing(GlobalTableEntry::currentElo, Comparator.reverseOrder())
                .thenComparing(performanceComparator)
                : performanceComparator;

        list.sort(primaryComparator);
        return list;
    }

    private void accumulateMatch(Map<String, PlayerAccumulator> accMap, Match match) {
        boolean individualEligible = StatsCutoffConstants.isIndividualStatsEligible(match.getCreatedAt());
        boolean ownGoalsEligible = StatsCutoffConstants.isOwnGoalsStatsEligible(match.getCreatedAt());
        accumulateSide(accMap, match.getHomeSide(), match.getAwaySide(), individualEligible, ownGoalsEligible);
        accumulateSide(accMap, match.getAwaySide(), match.getHomeSide(), individualEligible, ownGoalsEligible);
    }

    private void accumulateSide(
            Map<String, PlayerAccumulator> accMap,
            Match.MatchSide ownSide,
            Match.MatchSide oppSide,
            boolean individualEligible,
            boolean ownGoalsEligible
    ) {
        if (ownSide == null || oppSide == null || ownSide.getPlayers() == null) {
            return;
        }
        int ownGoals = ownSide.getGoals();
        int oppGoals = oppSide.getGoals();
        int win = ownGoals > oppGoals ? 1 : 0;
        int draw = ownGoals == oppGoals ? 1 : 0;
        int loss = ownGoals < oppGoals ? 1 : 0;

        for (Match.PlayerStats ps : ownSide.getPlayers()) {
            String pid = ps.getPlayerId();
            if (pid == null || pid.isBlank()) {
                continue;
            }
            PlayerAccumulator acc = accMap.computeIfAbsent(pid, k -> new PlayerAccumulator());
            acc.matchesPlayed++;
            acc.wins += win;
            acc.draws += draw;
            acc.losses += loss;
            acc.goalsScored += ownGoals;
            acc.goalsLost += oppGoals;
            if (individualEligible) {
                acc.matchesSinceIndividualStats++;
                acc.individualGoals += ps.getGoals();
                acc.assists += ps.getAssists();
                acc.yellowCards += ps.getYellowCards();
                acc.redCards += ps.getRedCards();
            }
            if (ownGoalsEligible) {
                acc.matchesSinceOwnGoalsStats++;
                acc.ownGoals += ps.getOwnGoals();
            }
        }
    }

    private String resolveMatchCompetitionType(Match match, Map<String, String> seasonTypeById) {
        if (match.getSeasonId() != null && seasonTypeById.containsKey(match.getSeasonId())) {
            return seasonTypeById.get(match.getSeasonId());
        }
        if ((match.getCupStage() != null && !match.getCupStage().isBlank())
                || (match.getCupFixtureId() != null && !match.getCupFixtureId().isBlank())) {
            return Season.COMPETITION_TYPE_CUP;
        }
        return Season.COMPETITION_TYPE_SEASON;
    }

    private String resolveMatchFormat(Match match, Map<String, String> seasonFormatById) {
        if (match.getSeasonId() != null && seasonFormatById.containsKey(match.getSeasonId())) {
            return seasonFormatById.get(match.getSeasonId());
        }
        int homeCount = (match.getHomeSide() != null && match.getHomeSide().getPlayers() != null)
                ? match.getHomeSide().getPlayers().size() : 0;
        int awayCount = (match.getAwaySide() != null && match.getAwaySide().getPlayers() != null)
                ? match.getAwaySide().getPlayers().size() : 0;
        return (homeCount == 1 && awayCount == 1) ? FORMAT_ONE_VS_ONE : FORMAT_TWO_VS_TWO;
    }

    private void collectPlayerIds(Match match, Set<String> target) {
        if (match == null) {
            return;
        }
        if (match.getHomeSide() != null && match.getHomeSide().getPlayers() != null) {
            for (Match.PlayerStats ps : match.getHomeSide().getPlayers()) {
                if (ps.getPlayerId() != null && !ps.getPlayerId().isBlank()) {
                    target.add(ps.getPlayerId());
                }
            }
        }
        if (match.getAwaySide() != null && match.getAwaySide().getPlayers() != null) {
            for (Match.PlayerStats ps : match.getAwaySide().getPlayers()) {
                if (ps.getPlayerId() != null && !ps.getPlayerId().isBlank()) {
                    target.add(ps.getPlayerId());
                }
            }
        }
    }

    private static final class PlayerAccumulator {
        int matchesPlayed;
        int matchesSinceIndividualStats;
        int matchesSinceOwnGoalsStats;
        int wins;
        int draws;
        int losses;
        int individualGoals;
        int assists;
        int ownGoals;
        int goalsScored;
        int goalsLost;
        int yellowCards;
        int redCards;
    }
}