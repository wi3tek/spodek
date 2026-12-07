package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.stereotype.Service;
import pl.backend.spodek.config.LimitsProperties;
import pl.backend.spodek.dto.MatchDTO;
import pl.backend.spodek.event.LiveEventPublisher;
import pl.backend.spodek.mapper.MatchMapper;
import pl.backend.spodek.model.AppNotification;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.LeagueMatchFormat;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.SportType;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.rating.service.RatingHistoryService;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.MatchweekRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class MatchService {

    private final MatchRepository matchRepository;
    private final LeagueRepository leagueRepository;
    private final SeasonRepository seasonRepository;
    private final AdminService adminService;
    private final PlayerRepository playerRepository;
    private final RatingHistoryService ratingHistoryService;
    private final SeasonService seasonService;
    private final LiveEventPublisher liveEventPublisher;
    private final MatchMapper matchMapper;
    private final LeagueAccessService accessService;
    private final LeagueTeamAliasService leagueTeamAliasService;
    private final NotificationService notificationService;
    private final MatchweekRepository matchweekRepository;
    private final LimitsProperties limitsProperties;

    @CacheEvict(value = { "stats", "teamStats", "playerProfileStats", "liveResponse" }, allEntries = true)
    public Match createMatch(Match match) {
        validateMatchHeader(match);
        String leagueId = seasonService.getLeagueIdBySeason(match.getSeasonId());
        validateMatchSides(match, leagueId);
        validatePlayersAvailability(match, null);
        assertDailyMatchAndRosterLimits(leagueId, match, true);
        match.setId(null);
        match.setLeagueId(leagueId);
        match.setComments(formatCommentsWithAuthor(match.getComments(), null, leagueId));
        Match savedMatch = matchRepository.save(match);

        LocalDateTime activityAt = resolveMatchActivityAt(savedMatch);
        updateLeagueOnMatchSave(leagueId, activityAt, savedMatch);
        updateSeasonLastMatchAt(savedMatch.getSeasonId(), activityAt);

        if (savedMatch.isFinished()) {
            ratingHistoryService.applyMatchRating(savedMatch);
            notifyLeagueMilestonesIfReached(savedMatch, leagueId);
        }

        liveEventPublisher.publishEvent(match.getSeasonId(), match.getLeagueId());
        notifyMatchParticipants(savedMatch, leagueId);
        return savedMatch;
    }

    private void notifyMatchParticipants(Match savedMatch, String leagueId) {
        try {
            String creatorId = null;
            try {
                creatorId = accessService.getCurrentUser().getId();
            } catch (Exception ignored) {
                // Brak kontekstu sesji (np. import)
            }

            List<String> participantPlayerIds = new ArrayList<>();
            if (savedMatch.getHomeSide() != null && savedMatch.getHomeSide().getPlayers() != null) {
                savedMatch.getHomeSide().getPlayers().forEach(ps -> participantPlayerIds.add(ps.getPlayerId()));
            }
            if (savedMatch.getAwaySide() != null && savedMatch.getAwaySide().getPlayers() != null) {
                savedMatch.getAwaySide().getPlayers().forEach(ps -> participantPlayerIds.add(ps.getPlayerId()));
            }
            if (participantPlayerIds.isEmpty()) {
                return;
            }

            String leagueName = leagueRepository.findById(leagueId)
                    .map(League::getName)
                    .orElse("Liga");

            Set<String> notifiedUsers = new HashSet<>();
            for (Player player : playerRepository.findAllById(participantPlayerIds)) {
                String uid = player.getUserId();
                if (uid == null || uid.isBlank() || uid.equals(creatorId) || !notifiedUsers.add(uid)) {
                    continue;
                }
                notificationService.createAndPush(
                        uid,
                        AppNotification.TYPE_MATCH_ADDED,
                        "⚽ Nowy mecz w lidze " + leagueName,
                        "Dodano nowy mecz z udziałem gracza " + player.getAlias() + " w lidze " + leagueName + ".",
                        leagueId,
                        savedMatch.getSeasonId(),
                        "/season/" + savedMatch.getSeasonId()
                );
            }
        } catch (Exception ex) {
            log.warn("Nie udało się wysłać powiadomień o meczu {}: {}", savedMatch.getId(), ex.getMessage());
        }
    }

    private static final Set<Integer> MILESTONE_THRESHOLDS = Set.of(10, 25, 50, 100, 150, 200, 250, 300, 500, 1000);

    private void notifyLeagueMilestonesIfReached(Match finishedMatch, String leagueId) {
        try {
            if (finishedMatch == null || leagueId == null) {
                return;
            }
            List<Match> finishedLeagueMatches = matchRepository.findByLeagueIdAndFinished(leagueId, true);
            League league = leagueRepository.findById(leagueId).orElse(null);

            Set<String> leaguePlayerIds = new LinkedHashSet<>();
            if (league != null) {
                leaguePlayerIds.addAll(league.getRosterPlayerIdsSafe());
            }
            for (Match m : finishedLeagueMatches) {
                leaguePlayerIds.addAll(extractMatchPlayerIds(m));
            }
            leaguePlayerIds.addAll(extractMatchPlayerIds(finishedMatch));
            if (leaguePlayerIds.isEmpty()) {
                return;
            }

            List<Player> leaguePlayers = playerRepository.findAllById(new ArrayList<>(leaguePlayerIds));
            if (leaguePlayers.isEmpty()) {
                return;
            }
            Map<String, String> playerAliases = new HashMap<>();
            Set<String> recipientUserIds = new LinkedHashSet<>();
            for (Player p : leaguePlayers) {
                playerAliases.put(p.getId(), p.getAlias());
                if (p.getUserId() != null && !p.getUserId().isBlank()) {
                    recipientUserIds.add(p.getUserId());
                }
            }
            if (recipientUserIds.isEmpty()) {
                return;
            }

            String leagueName = league != null && league.getName() != null ? league.getName() : "Liga";

            List<String> milestoneMessages = new ArrayList<>();
            collectSideMilestones(finishedMatch.getHomeSide(), finishedMatch.getAwaySide(), finishedLeagueMatches, playerAliases, milestoneMessages);
            collectSideMilestones(finishedMatch.getAwaySide(), finishedMatch.getHomeSide(), finishedLeagueMatches, playerAliases, milestoneMessages);

            if (milestoneMessages.isEmpty()) {
                return;
            }

            String link = "/season/" + finishedMatch.getSeasonId();
            for (String text : milestoneMessages) {
                for (String uid : recipientUserIds) {
                    notificationService.createAndPush(
                            uid,
                            AppNotification.TYPE_MILESTONE,
                            "🏆 Kamień milowy — " + leagueName,
                            text,
                            leagueId,
                            finishedMatch.getSeasonId(),
                            link
                    );
                }
            }
        } catch (Exception ex) {
            log.warn("Nie udało się sprawdzić kamieni milowych dla meczu {}: {}", finishedMatch.getId(), ex.getMessage());
        }
    }

    private void collectSideMilestones(
            Match.MatchSide side,
            Match.MatchSide opponentSide,
            List<Match> finishedLeagueMatches,
            Map<String, String> playerAliases,
            List<String> outMessages
    ) {
        if (side == null || side.getPlayers() == null || side.getPlayers().isEmpty()) {
            return;
        }
        int ownScore = side.getGoals();
        int oppScore = opponentSide != null ? opponentSide.getGoals() : 0;
        boolean wonThisMatch = ownScore > oppScore;

        for (Match.PlayerStats ps : side.getPlayers()) {
            String playerId = ps.getPlayerId();
            if (playerId == null) {
                continue;
            }
            int totalMatches = 0;
            int totalWins = 0;
            int totalGoals = 0;
            int totalAssists = 0;

            for (Match m : finishedLeagueMatches) {
                Match.PlayerStats found = findPlayerInSide(m.getHomeSide(), playerId);
                boolean inHome = found != null;
                if (!inHome) {
                    found = findPlayerInSide(m.getAwaySide(), playerId);
                }
                if (found == null) {
                    continue;
                }
                totalMatches++;
                totalGoals += found.getGoals();
                totalAssists += found.getAssists();
                int hScore = m.getHomeSide() != null ? m.getHomeSide().getGoals() : 0;
                int aScore = m.getAwaySide() != null ? m.getAwaySide().getGoals() : 0;
                if ((inHome && hScore > aScore) || (!inHome && aScore > hScore)) {
                    totalWins++;
                }
            }

            String alias = playerAliases.getOrDefault(playerId, "Gracz");
            List<String> achievements = new ArrayList<>();
            if (MILESTONE_THRESHOLDS.contains(totalMatches)) {
                achievements.add(totalMatches + ". mecz");
            }
            if (wonThisMatch && MILESTONE_THRESHOLDS.contains(totalWins)) {
                achievements.add(totalWins + ". wygrana");
            }
            Integer crossedGoals = crossedThreshold(totalGoals - ps.getGoals(), totalGoals);
            if (crossedGoals != null) {
                achievements.add(crossedGoals + ". gol");
            }
            Integer crossedAssists = crossedThreshold(totalAssists - ps.getAssists(), totalAssists);
            if (crossedAssists != null) {
                achievements.add(crossedAssists + ". asysta");
            }
            if (ps.getGoals() >= 3) {
                achievements.add("hattrick (" + ps.getGoals() + " gole)");
            }
            if (!achievements.isEmpty()) {
                outMessages.add(alias + ": " + String.join(", ", achievements) + " w lidze!");
            }
        }
    }

    private Match.PlayerStats findPlayerInSide(Match.MatchSide side, String playerId) {
        if (side == null || side.getPlayers() == null) {
            return null;
        }
        for (Match.PlayerStats ps : side.getPlayers()) {
            if (playerId.equals(ps.getPlayerId())) {
                return ps;
            }
        }
        return null;
    }

    private Integer crossedThreshold(int before, int after) {
        if (after <= before) {
            return null;
        }
        for (Integer threshold : MILESTONE_THRESHOLDS) {
            if (before < threshold && after >= threshold) {
                return threshold;
            }
        }
        return null;
    }

    @CacheEvict(value = { "stats", "teamStats", "playerProfileStats", "liveResponse" }, allEntries = true)
    public Match updateMatch(String matchId, Match matchDetails) {
        validateMatchHeader(matchDetails);
        Match existingMatch = matchRepository.findById(matchId).orElseThrow();
        validateMatchSides(matchDetails, existingMatch.getLeagueId());
        validatePlayersAvailability(matchDetails, matchId);
        assertDailyMatchAndRosterLimits(existingMatch.getLeagueId(), matchDetails, false);

        if (existingMatch.isFinished()) {
            log.warn("🚫 Odmowa edycji: Mecz {} jest już zakończony!", matchId);
            throw new IllegalArgumentException("Nie można edytować zakończonego meczu.");
        }

        existingMatch.setMatchweek(matchDetails.getMatchweek());
        existingMatch.setHomeSide(matchDetails.getHomeSide());
        existingMatch.setAwaySide(matchDetails.getAwaySide());
        existingMatch.setComments(
                formatCommentsWithAuthor(matchDetails.getComments(), existingMatch.getComments(), existingMatch.getLeagueId())
        );

        clearLiveRatings(existingMatch);
        if (!matchDetails.isFinished()) {
            ratingHistoryService.enrichMatchWithLiveRating(existingMatch);
        }

        existingMatch.setFinished(matchDetails.isFinished());
        Match updatedMatch = matchRepository.save(existingMatch);

        LocalDateTime activityAt = resolveMatchActivityAt(updatedMatch);
        updateLeagueOnMatchSave(updatedMatch.getLeagueId(), activityAt, updatedMatch);
        updateSeasonLastMatchAt(updatedMatch.getSeasonId(), activityAt);

        if (updatedMatch.isFinished()) {
            ratingHistoryService.recalculateHistoryFromMatch(updatedMatch.getLeagueId(), updatedMatch.getCreatedAt());
            notifyLeagueMilestonesIfReached(updatedMatch, updatedMatch.getLeagueId());
        }

        liveEventPublisher.publishEvent(existingMatch.getSeasonId(), existingMatch.getLeagueId());
        return updatedMatch;
    }

    public List<MatchDTO> getMatchesBySeason(String seasonId) {
        List<Match> matches = matchRepository.findBySeasonIdOrderByCreatedAtDesc(seasonId);
        String leagueId = matches.isEmpty() ? seasonService.getLeagueIdBySeason(seasonId) : matches.getFirst().getLeagueId();

        Map<String, Team> teamMap = adminService.getTeamsMap();
        Map<String, Player> playerMap = adminService.getPlayersMapForLeague(leagueId);
        Map<String, String> leagueAliases = leagueTeamAliasService.getAliasMap(leagueId);

        return matches.stream()
                .map(m -> matchMapper.toDto(m, teamMap, playerMap, leagueAliases))
                .toList();
    }

    private void validatePlayersAvailability(Match newMatch, String currentMatchId) {
        Set<String> incomingPlayers = new HashSet<>();

        if (newMatch.getHomeSide() != null && newMatch.getHomeSide().getPlayers() != null) {
            newMatch.getHomeSide().getPlayers().forEach(p -> incomingPlayers.add(p.getPlayerId()));
        }
        if (newMatch.getAwaySide() != null && newMatch.getAwaySide().getPlayers() != null) {
            newMatch.getAwaySide().getPlayers().forEach(p -> incomingPlayers.add(p.getPlayerId()));
        }

        if (incomingPlayers.isEmpty()) return;

        List<Match> activeMatches = matchRepository.findBySeasonIdAndFinished(newMatch.getSeasonId(), false);

        for (Match activeMatch : activeMatches) {
            if (currentMatchId != null && activeMatch.getId().equals(currentMatchId)) {
                continue;
            }

            List<String> activePlayerIds = new ArrayList<>();
            if (activeMatch.getHomeSide() != null && activeMatch.getHomeSide().getPlayers() != null) {
                activeMatch.getHomeSide().getPlayers().forEach(p -> activePlayerIds.add(p.getPlayerId()));
            }
            if (activeMatch.getAwaySide() != null && activeMatch.getAwaySide().getPlayers() != null) {
                activeMatch.getAwaySide().getPlayers().forEach(p -> activePlayerIds.add(p.getPlayerId()));
            }

            for (String activePlayerId : activePlayerIds) {
                if (incomingPlayers.contains(activePlayerId)) {
                    String alias = getPlayerAliasFromMatch(newMatch, activePlayerId);
                    throw new IllegalArgumentException("Gracz " + alias + " aktualnie gra w innym trwającym meczu!");
                }
            }
        }
    }

    private String getPlayerAliasFromMatch(Match match, String playerId) {
        if (match.getHomeSide() != null) {
            for (var p : match.getHomeSide().getPlayers()) {
                if (p.getPlayerId().equals(playerId))
                    return playerRepository.findById(playerId).map(Player::getAlias).orElseThrow(() -> new IllegalArgumentException("Player not found, id: " + playerId));
            }
        }
        if (match.getAwaySide() != null) {
            for (var p : match.getAwaySide().getPlayers()) {
                if (p.getPlayerId().equals(playerId))
                    return playerRepository.findById(playerId).map(Player::getAlias).orElseThrow(() -> new IllegalArgumentException("Player not found, id: " + playerId));
            }
        }
        return "o podanym ID";
    }

    private void clearLiveRatings(Match match) {
        if (match.getHomeSide() != null && match.getHomeSide().getPlayers() != null) {
            match.getHomeSide().getPlayers().forEach(p -> {
                p.setLiveRating(null);
                p.setLiveRatingDifference(null);
            });
        }
        if (match.getAwaySide() != null && match.getAwaySide().getPlayers() != null) {
            match.getAwaySide().getPlayers().forEach(p -> {
                p.setLiveRating(null);
                p.setLiveRatingDifference(null);
            });
        }
    }

    @CacheEvict(value = { "stats", "teamStats", "playerProfileStats", "liveResponse" }, allEntries = true)
    public void deleteMatch(String matchId) {
        Match existingMatch = matchRepository.findById(matchId)
                .orElseThrow(() -> new IllegalArgumentException("Mecz o podanym ID nie istnieje: " + matchId));

        String leagueId = existingMatch.getLeagueId();
        String seasonId = existingMatch.getSeasonId();
        int matchweekNumber = existingMatch.getMatchweek();
        matchRepository.delete(existingMatch);

        if (matchRepository.findBySeasonIdAndMatchweek(seasonId, matchweekNumber).isEmpty()) {
            matchweekRepository.findBySeasonIdAndMatchweek(seasonId, matchweekNumber)
                    .filter(mw -> mw.getPresentPlayerIds() == null || mw.getPresentPlayerIds().isEmpty())
                    .ifPresent(matchweekRepository::delete);
        }

        LocalDateTime latestLeagueRemaining = matchRepository
                .findFirstByLeagueIdOrderByUpdatedAtDescCreatedAtDesc(leagueId)
                .map(this::resolveMatchActivityAt)
                .orElse(null);
        updateLeagueLastMatchAt(leagueId, latestLeagueRemaining);

        LocalDateTime latestSeasonRemaining = matchRepository
                .findFirstBySeasonIdOrderByUpdatedAtDescCreatedAtDesc(seasonId)
                .map(this::resolveMatchActivityAt)
                .orElse(null);
        updateSeasonLastMatchAt(seasonId, latestSeasonRemaining);

        if (existingMatch.isFinished()) {
            log.info("🗑️ Usunięto zakończony mecz {}. Uruchamiam przeliczanie wsteczne ELO.", matchId);
            ratingHistoryService.recalculateHistoryFromMatch(leagueId, existingMatch.getCreatedAt());
        }

        liveEventPublisher.publishEvent(existingMatch.getSeasonId(), existingMatch.getLeagueId());
    }

    private void assertDailyMatchAndRosterLimits(String leagueId, Match match, boolean checkDailyMatchLimit) {
        if (leagueId == null || leagueId.isBlank()) {
            return;
        }
        League league = leagueRepository.findById(leagueId).orElse(null);
        if (league == null) {
            return;
        }
        AppUser currentUser = null;
        try {
            currentUser = accessService.getCurrentUser();
        } catch (Exception ignored) {
            // Brak kontekstu sesji (np. wywołanie systemowe/testowe)
        }
        if (checkDailyMatchLimit) {
            String ownerPlan = accessService.resolveOwnerPlan(league, currentUser);
            int maxMatchesPerDay = limitsProperties.forPlan(ownerPlan).maxMatchesPerDay();
            long todayMatches = matchRepository.countByLeagueIdAndCreatedAtGreaterThanEqual(
                    leagueId, LocalDate.now().atStartOfDay());
            if (todayMatches >= maxMatchesPerDay) {
                String hint = AppUser.PLAN_FREE.equals(ownerPlan)
                        ? " Przejdź na plan PRO, aby dodawać więcej meczów."
                        : "";
                throw new IllegalStateException("Osiągnięto dzienny limit " + maxMatchesPerDay
                        + " meczów w tej lidze dla planu " + ownerPlan + "." + hint);
            }
        }
        accessService.assertLeagueRosterLimit(league, extractMatchPlayerIds(match), currentUser);
    }

    private LocalDateTime resolveMatchActivityAt(Match match) {
        if (match == null) return LocalDateTime.now();
        if (match.getUpdatedAt() != null) return match.getUpdatedAt();
        if (match.getCreatedAt() != null) return match.getCreatedAt();
        return LocalDateTime.now();
    }

    private void updateLeagueOnMatchSave(String leagueId, LocalDateTime lastMatchAt, Match match) {
        if (leagueId == null || leagueId.isBlank()) return;
        Set<String> usedPlayerIds = extractMatchPlayerIds(match);
        leagueRepository.findById(leagueId).ifPresent(league -> {
            league.setLastMatchAt(lastMatchAt);
            if (!usedPlayerIds.isEmpty()) {
                league.getRosterPlayerIdsSafe().addAll(usedPlayerIds);
            }
            leagueRepository.save(league);
        });
    }

    private Set<String> extractMatchPlayerIds(Match match) {
        if (match == null) {
            return Set.of();
        }
        Set<String> ids = new LinkedHashSet<>();
        if (match.getHomeSide() != null && match.getHomeSide().getPlayers() != null) {
            match.getHomeSide().getPlayers().forEach(ps -> {
                if (ps.getPlayerId() != null && !ps.getPlayerId().isBlank()) {
                    ids.add(ps.getPlayerId());
                }
            });
        }
        if (match.getAwaySide() != null && match.getAwaySide().getPlayers() != null) {
            match.getAwaySide().getPlayers().forEach(ps -> {
                if (ps.getPlayerId() != null && !ps.getPlayerId().isBlank()) {
                    ids.add(ps.getPlayerId());
                }
            });
        }
        return ids;
    }

    private void updateLeagueLastMatchAt(String leagueId, LocalDateTime lastMatchAt) {
        if (leagueId == null || leagueId.isBlank()) return;
        leagueRepository.findById(leagueId).ifPresent(league -> {
            league.setLastMatchAt(lastMatchAt);
            leagueRepository.save(league);
        });
    }

    private void updateSeasonLastMatchAt(String seasonId, LocalDateTime lastMatchAt) {
        if (seasonId == null || seasonId.isBlank()) return;
        seasonRepository.findById(seasonId).ifPresent(season -> {
            season.setLastMatchAt(lastMatchAt);
            seasonRepository.save(season);
        });
    }

    @CacheEvict(value = "liveResponse", allEntries = true)
    public Match addComment(String matchId, String commentText) {
        Match existingMatch = matchRepository.findById(matchId)
                .orElseThrow(() -> new NoSuchElementException("Mecz nie istnieje: " + matchId));
        if (existingMatch.getComments() == null) {
            existingMatch.setComments(new ArrayList<>());
        }
        existingMatch.getComments().add(commentText.trim());
        Match saved = matchRepository.save(existingMatch);
        liveEventPublisher.publishEvent(saved.getSeasonId(), saved.getLeagueId());
        return saved;
    }

    private List<String> formatCommentsWithAuthor(List<String> incoming, List<String> existing, String leagueId) {
        if (incoming == null || incoming.isEmpty()) {
            return incoming;
        }
        Set<String> existingSet = existing != null ? new HashSet<>(existing) : Set.of();
        AppUser user = accessService.getCurrentUser();
        String authorAlias = accessService.resolveDisplayAlias(leagueId, user);
        String prefix = authorAlias + ": ";

        return incoming.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(c -> !c.isEmpty())
                .limit(50)
                .map(c -> c.length() > 400 ? c.substring(0, 400) : c)
                .map(c -> (existingSet.contains(c) || c.startsWith(prefix)) ? c : prefix + c)
                .collect(java.util.stream.Collectors.toCollection(ArrayList::new));
    }

    private void validateMatchHeader(Match match) {
        if (match == null || match.getSeasonId() == null || match.getSeasonId().isBlank()) {
            throw new IllegalArgumentException("Identyfikator sezonu jest wymagany.");
        }
        if (match.getMatchweek() < 1 || match.getMatchweek() > 999) {
            throw new IllegalArgumentException("Numer kolejki musi mieścić się w zakresie 1–999.");
        }
    }

    private record SideBounds(int minPlayers, int maxPlayers, String formatLabel) {}

    private SideBounds resolveSideBounds(String leagueId) {
        if (leagueId == null || leagueId.isBlank()) {
            return resolveSideBounds(SportType.DEFAULT, LeagueMatchFormat.DEFAULT);
        }
        return leagueRepository.findById(leagueId)
                .map(l -> resolveSideBounds(l.getEffectiveSportType(), l.getEffectiveMatchFormat()))
                .orElseGet(() -> resolveSideBounds(SportType.DEFAULT, LeagueMatchFormat.DEFAULT));
    }

    private SideBounds resolveSideBounds(SportType sportType, LeagueMatchFormat matchFormat) {
        int sportMax = sportType.getMaxPlayersPerSide();
        return switch (matchFormat) {
            case ONE_VS_ONE -> new SideBounds(1, 1, "1v1");
            case TWO_VS_TWO -> new SideBounds(Math.min(2, sportMax), Math.min(2, sportMax), "2v2");
            case MIXED -> new SideBounds(1, sportMax, "MIXED");
        };
    }

    private void validateMatchSides(Match match, String leagueId) {
        SideBounds bounds = resolveSideBounds(leagueId);
        sanitizeSide(match.getHomeSide(), bounds);
        sanitizeSide(match.getAwaySide(), bounds);

        Set<String> seen = new HashSet<>();
        for (Match.MatchSide side : List.of(match.getHomeSide(), match.getAwaySide())) {
            if (side.getPlayers() == null) {
                continue;
            }
            for (Match.PlayerStats ps : side.getPlayers()) {
                if (ps.getPlayerId() == null || ps.getPlayerId().isBlank()) {
                    throw new IllegalArgumentException("Identyfikator gracza jest wymagany.");
                }
                if (!seen.add(ps.getPlayerId())) {
                    throw new IllegalArgumentException("Ten sam gracz nie może wystąpić w meczu więcej niż raz.");
                }
            }
        }
    }

    private void sanitizeSide(Match.MatchSide side, SideBounds bounds) {
        if (side == null) {
            throw new IllegalArgumentException("Brak danych strony meczu.");
        }
        side.setGoals(Math.clamp(side.getGoals(), 0, 99));
        int playerCount = side.getPlayers() != null ? side.getPlayers().size() : 0;
        if (bounds.minPlayers() == bounds.maxPlayers() && playerCount != bounds.minPlayers()) {
            String playerNoun = bounds.minPlayers() == 1 ? "gracza" : "graczy";
            throw new IllegalArgumentException(
                    "Format ligi " + bounds.formatLabel() + " wymaga dokładnie " + bounds.minPlayers() + " " + playerNoun + " w każdej drużynie."
            );
        }
        if (playerCount < bounds.minPlayers()) {
            throw new IllegalArgumentException("Wymagany jest co najmniej " + bounds.minPlayers() + " gracz na drużynę.");
        }
        if (playerCount > bounds.maxPlayers()) {
            throw new IllegalArgumentException("Maksymalnie " + bounds.maxPlayers() + " graczy na jedną drużynę.");
        }
        if (side.getPlayers() != null) {
            for (Match.PlayerStats ps : side.getPlayers()) {
                ps.setGoals(Math.clamp(ps.getGoals(), 0, 99));
                ps.setOwnGoals(Math.clamp(ps.getOwnGoals(), 0, 20));
                ps.setAssists(Math.clamp(ps.getAssists(), 0, 99));
                ps.setYellowCards(Math.clamp(ps.getYellowCards(), 0, 20));
                ps.setRedCards(Math.clamp(ps.getRedCards(), 0, 20));
            }
        }
    }
}
