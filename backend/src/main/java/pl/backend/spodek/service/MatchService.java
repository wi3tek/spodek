package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.MatchDTO;
import pl.backend.spodek.event.LiveEventPublisher;
import pl.backend.spodek.mapper.MatchMapper;
import pl.backend.spodek.model.AppNotification;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.rating.service.RatingHistoryService;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.security.LeagueAccessService;

import java.time.LocalDateTime;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class MatchService {

    private final MatchRepository matchRepository;
    private final LeagueRepository leagueRepository;
    private final AdminService adminService;
    private final PlayerRepository playerRepository;
    private final RatingHistoryService ratingHistoryService;
    private final SeasonService seasonService;
    private final LiveEventPublisher liveEventPublisher;
    private final MatchMapper matchMapper;
    private final LeagueAccessService accessService;
    private final LeagueTeamAliasService leagueTeamAliasService;
    private final NotificationService notificationService;

    @CacheEvict(value = { "stats", "teamStats", "playerProfileStats", "liveResponse" }, allEntries = true)
    public Match createMatch(Match match) {
        validateMatchStructure(match);
        validatePlayersAvailability(match, null);
        String leagueId = seasonService.getLeagueIdBySeason(match.getSeasonId());
        validateUserUniquenessInLeague(match, leagueId, null);
        match.setId(null);
        match.setLeagueId(leagueId);
        match.setComments(formatCommentsWithAuthor(match.getComments(), null, leagueId));
        Match savedMatch = matchRepository.save(match);

        updateLeagueLastMatchAt(leagueId, savedMatch.getCreatedAt() != null ? savedMatch.getCreatedAt() : LocalDateTime.now());

        if (savedMatch.isFinished()) {
            ratingHistoryService.applyMatchRating(savedMatch);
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

    @CacheEvict(value = { "stats", "teamStats", "playerProfileStats", "liveResponse" }, allEntries = true)
    public Match updateMatch(String matchId, Match matchDetails) {
        validateMatchStructure(matchDetails);
        validatePlayersAvailability(matchDetails, matchId);

        Match existingMatch = matchRepository.findById(matchId).orElseThrow();
        validateUserUniquenessInLeague(matchDetails, existingMatch.getLeagueId(), matchId);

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

        if (!matchDetails.isFinished()) {
            ratingHistoryService.enrichMatchWithLiveRating(existingMatch);
        } else {
            clearLiveRatings(existingMatch);
        }

        existingMatch.setFinished(matchDetails.isFinished());
        Match updatedMatch = matchRepository.save(existingMatch);

        if (updatedMatch.isFinished()) {
            ratingHistoryService.recalculateHistoryFromMatch(updatedMatch.getLeagueId(), updatedMatch.getCreatedAt());
        }

        liveEventPublisher.publishEvent(existingMatch.getSeasonId(), existingMatch.getLeagueId());
        return updatedMatch;
    }

    public List<MatchDTO> getMatchesBySeason(String seasonId) {
        List<Match> matches = matchRepository.findBySeasonIdOrderByCreatedAtDesc(seasonId);
        String leagueId = matches.isEmpty() ? seasonService.getLeagueIdBySeason(seasonId) : matches.getFirst().getLeagueId();

        Map<String, Team> teamMap = adminService.getTeamsMap();
        Map<String, Player> playerMap = adminService.getPlayersMap();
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

    private void validateUserUniquenessInLeague(Match match, String leagueId, String excludeMatchId) {
        if (leagueId == null || leagueId.isBlank()) {
            return;
        }
        List<String> incomingIds = new ArrayList<>();
        if (match.getHomeSide() != null && match.getHomeSide().getPlayers() != null) {
            match.getHomeSide().getPlayers().forEach(p -> incomingIds.add(p.getPlayerId()));
        }
        if (match.getAwaySide() != null && match.getAwaySide().getPlayers() != null) {
            match.getAwaySide().getPlayers().forEach(p -> incomingIds.add(p.getPlayerId()));
        }
        if (incomingIds.isEmpty()) {
            return;
        }

        Map<String, Player> incomingPlayers = new LinkedHashMap<>();
        for (Player p : playerRepository.findAllById(incomingIds)) {
            incomingPlayers.put(p.getId(), p);
        }

        // 1. Ten sam użytkownik nie może mieć dwóch różnych graczy w tym samym meczu
        Map<String, Player> seenUserInMatch = new HashMap<>();
        for (String pId : incomingIds) {
            Player player = incomingPlayers.get(pId);
            if (player == null || player.getUserId() == null || player.getUserId().isBlank()) {
                continue;
            }
            Player firstPlayer = seenUserInMatch.putIfAbsent(player.getUserId(), player);
            if (firstPlayer != null && !firstPlayer.getId().equals(player.getId())) {
                throw new IllegalStateException(
                        "Użytkownik ma już zarejestrowanego gracza: " + firstPlayer.getAlias() + " w tej lidze. Sprawdź zasady."
                );
            }
        }

        // 2. Ten sam użytkownik nie może mieć innego gracza w innych meczach tej samej ligi
        for (Player player : incomingPlayers.values()) {
            if (player.getUserId() == null || player.getUserId().isBlank()) {
                continue;
            }
            List<Player> userPlayers = playerRepository.findByUserId(player.getUserId());
            for (Player other : userPlayers) {
                if (other.getId().equals(player.getId())) {
                    continue;
                }
                boolean alreadyPlayedInLeague = matchRepository.findByLeagueIdAndPlayerInvolvement(leagueId, other.getId())
                        .stream()
                        .anyMatch(m -> excludeMatchId == null || !excludeMatchId.equals(m.getId()));
                if (alreadyPlayedInLeague) {
                    throw new IllegalStateException(
                            "Użytkownik ma już zarejestrowanego gracza: " + other.getAlias() + " w tej lidze. Sprawdź zasady."
                    );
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
        matchRepository.delete(existingMatch);

        LocalDateTime latestRemaining = matchRepository.findFirstByLeagueIdOrderByCreatedAtDesc(leagueId)
                .map(Match::getCreatedAt)
                .orElse(null);
        updateLeagueLastMatchAt(leagueId, latestRemaining);

        if (existingMatch.isFinished()) {
            log.info("🗑️ Usunięto zakończony mecz {}. Uruchamiam przeliczanie wsteczne ELO.", matchId);
            ratingHistoryService.recalculateHistoryFromMatch(leagueId, existingMatch.getCreatedAt());
        }

        liveEventPublisher.publishEvent(existingMatch.getSeasonId(), existingMatch.getLeagueId());
    }

    private void updateLeagueLastMatchAt(String leagueId, LocalDateTime lastMatchAt) {
        if (leagueId == null || leagueId.isBlank()) return;
        leagueRepository.findById(leagueId).ifPresent(league -> {
            league.setLastMatchAt(lastMatchAt);
            leagueRepository.save(league);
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

    private void validateMatchStructure(Match match) {
        if (match == null || match.getSeasonId() == null || match.getSeasonId().isBlank()) {
            throw new IllegalArgumentException("Identyfikator sezonu jest wymagany.");
        }
        if (match.getMatchweek() < 1 || match.getMatchweek() > 999) {
            throw new IllegalArgumentException("Numer kolejki musi mieścić się w zakresie 1–999.");
        }
        sanitizeSide(match.getHomeSide());
        sanitizeSide(match.getAwaySide());
    }

    private void sanitizeSide(Match.MatchSide side) {
        if (side == null) {
            throw new IllegalArgumentException("Brak danych strony meczu.");
        }
        side.setGoals(Math.clamp(side.getGoals(), 0, 99));
        if (side.getPlayers() != null) {
            if (side.getPlayers().size() > 4) {
                throw new IllegalArgumentException("Maksymalnie 4 graczy na jedną drużynę.");
            }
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