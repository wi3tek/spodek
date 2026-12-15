package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Matchweek;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.PlayerClaimRequest;
import pl.backend.spodek.model.PlayerRatingHistory;
import pl.backend.spodek.model.SupportThread;
import pl.backend.spodek.rating.service.RatingHistoryService;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerClaimRequestRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.UserRepository;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Drzewo scalania profilu gościa (A) z dotychczasowym profilem konta (B).
 * Kolejność kroków w każdej gałęzi: remap -> (recalc ELO) -> usunięcie; wszystkie kroki są idempotentne,
 * więc wznowienie po awarii (status MERGING) wykonuje tę samą decyzję ponownie.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PlayerMergeService {

    static final int MAX_ALIAS_LENGTH = 24;
    private static final LocalDateTime EPOCH = LocalDateTime.of(1970, 1, 1, 0, 0);
    private static final String LEAGUE_ALIASES_COLLECTION = "league_player_aliases";

    private final PlayerRepository playerRepository;
    private final MatchRepository matchRepository;
    private final UserRepository userRepository;
    private final MongoTemplate mongoTemplate;
    private final RatingHistoryService ratingHistoryService;
    private final PlayerLinkService playerLinkService;
    private final AliasPolicyService aliasPolicyService;
    private final LeaguePlayerAliasService leaguePlayerAliasService;
    private final PlayerClaimRequestRepository claimRequestRepository;

    /** resolution == null oznacza gałąź 5 (wspólny mecz) - scalanie zablokowane. */
    public record MergeDecision(String resolution, String playerBId, Map<String, LocalDateTime> recalcFrom) {
        public boolean blocked() {
            return resolution == null;
        }
    }

    /** Sprawdza, czy docelowe konto może jeszcze przejąć profil gościa (jednorazowo, bez rozegranych meczów). */
    public void assertClaimantEligible(String claimantUserId, String candidateGuestId) {
        if (claimantUserId == null || claimantUserId.isBlank()) {
            throw new IllegalArgumentException("Brak docelowego konta użytkownika.");
        }
        Optional<Player> existing = playerRepository.findFirstByUserId(claimantUserId);
        if (existing.isPresent()) {
            Player b = existing.get();
            if (b.getId().equals(candidateGuestId)) {
                throw new IllegalStateException("Ten profil jest już powiązany z tym kontem.");
            }
            if (b.getClaimedAt() != null) {
                throw new IllegalStateException("Przekazanie profilu jest możliwe tylko raz — ten użytkownik przejął już wcześniej inny profil.");
            }
            if (matchRepository.countByPlayerInvolvement(b.getId()) > 0) {
                throw new IllegalStateException("Ten użytkownik ma już własny profil gracza z rozegranymi meczami — nie można przekazać mu kolejnego profilu.");
            }
        }
        boolean hasActiveOrAcceptedClaim = claimRequestRepository.existsByClaimantUserIdAndStatusIn(
                claimantUserId, List.of(PlayerClaimRequest.STATUS_ACCEPTED, PlayerClaimRequest.STATUS_MERGING));
        if (hasActiveOrAcceptedClaim) {
            throw new IllegalStateException("Przekazanie profilu jest możliwe tylko raz — ten użytkownik przejął już wcześniej inny profil.");
        }
    }

    /** Ustala gałąź drzewa dla gościa A i konta userId. Nie modyfikuje danych. */
    public MergeDecision decide(Player a, String userId, String chosenAlias) {
        assertClaimantEligible(userId, a.getId());
        Optional<Player> existing = playerRepository.findFirstByUserId(userId);
        if (existing.isEmpty()) {
            assertAliasAvailable(a, null, userId, chosenAlias);
            return new MergeDecision(PlayerClaimRequest.RESOLUTION_LINKED, null, Map.of());
        }

        Player b = existing.get();
        assertAliasAvailable(a, b.getId(), userId, chosenAlias);
        return new MergeDecision(PlayerClaimRequest.RESOLUTION_B_DELETED_EMPTY, b.getId(), Map.of());
    }

    /** Wariant zamiany profilu jest wyłączony po wprowadzeniu blokady kont z rozegranymi meczami. */
    public MergeDecision decideSwap(Player a, String userId, String chosenAlias) {
        throw new IllegalStateException("Zamiana profilu jest niedostępna — przekazanie profilu wymaga konta bez rozegranych meczów.");
    }

    /** Wykonuje zapisaną decyzję; bezpieczne do ponownego uruchomienia. */
    public void execute(String resolution, String playerAId, String playerBId,
                        Map<String, LocalDateTime> recalcFrom, String userId, String chosenAlias) {
        switch (resolution) {
            case PlayerClaimRequest.RESOLUTION_LINKED -> linkClaimant(playerAId, userId, chosenAlias);
            case PlayerClaimRequest.RESOLUTION_B_DELETED_EMPTY -> {
                String claimantImage = resolveExistingProfileImage(playerBId);
                removeEmptyProfile(playerAId, playerBId);
                linkClaimant(playerAId, userId, chosenAlias, claimantImage);
            }
            case PlayerClaimRequest.RESOLUTION_MERGED_DISJOINT,
                 PlayerClaimRequest.RESOLUTION_MERGED_RECALC,
                 PlayerClaimRequest.RESOLUTION_SWAPPED ->
                    throw new IllegalStateException("Scalanie i zamiana profili są wyłączone — przekazanie profilu wymaga konta bez rozegranych meczów.");
            default -> throw new IllegalArgumentException("Nieznany wynik scalania: " + resolution);
        }
        playerLinkService.evictCaches();
    }

    private String resolveExistingProfileImage(String playerBId) {
        if (playerBId == null || playerBId.isBlank()) {
            return null;
        }
        return playerRepository.findById(playerBId)
                .map(Player::getImageUrl)
                .filter(PlayerMergeService::hasText)
                .orElse(null);
    }

    private static boolean hasText(String value) {
        return value != null && !value.isBlank();
    }

    private void linkClaimant(String playerAId, String userId, String chosenAlias) {
        linkClaimant(playerAId, userId, chosenAlias, null);
    }

    private void linkClaimant(String playerAId, String userId, String chosenAlias, String claimantProfileImageUrl) {
        Player a = playerRepository.findById(playerAId)
                .orElseThrow(() -> new IllegalStateException("Profil gościa nie istnieje."));
        if (userId.equals(a.getUserId())) {
            return;
        }
        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalStateException("Konto przejmującego nie istnieje."));
        String targetImageUrl = hasText(user.getAvatarUrl()) ? user.getAvatarUrl() : claimantProfileImageUrl;
        if (hasText(targetImageUrl)) {
            a.setImageUrl(targetImageUrl);
        }
        String oldAlias = a.getAlias();
        String targetAlias = (chosenAlias != null && !chosenAlias.isBlank())
                ? aliasPolicyService.validateAlias(chosenAlias)
                : aliasPolicyService.validateAlias(oldAlias);
        if (oldAlias != null && !oldAlias.isBlank() && !targetAlias.equals(oldAlias)) {
            // w ligach, w których gość już grał, zostaje dotychczasowa nazwa
            leaguePlayerAliasService.preserveAlias(a.getId(), oldAlias);
        }
        Player linked = playerLinkService.linkToUser(a, userId, "CLAIM");
        aliasPolicyService.changeGlobalAlias(user, linked, targetAlias);
    }

    private void removeEmptyProfile(String playerAId, String playerBId) {
        if (playerBId == null) {
            return;
        }
        playerRepository.findById(playerBId).ifPresent(b -> {
            playerRepository.findById(playerAId).ifPresent(a -> {
                if (hasText(b.getImageUrl())) {
                    a.setImageUrl(b.getImageUrl());
                    playerRepository.save(a);
                }
            });
            remapReferences(playerBId, playerAId);
            playerRepository.delete(b);
            log.info("🗑️ Usunięto pusty profil {} przy przejęciu profilu {}", playerBId, playerAId);
        });
    }

    private void mergeIntoExisting(String playerAId, String playerBId, Map<String, LocalDateTime> recalcFrom,
                                   String userId, String chosenAlias) {
        Player a = playerRepository.findById(playerAId).orElse(null);
        Player b = playerRepository.findById(playerBId)
                .orElseThrow(() -> new IllegalStateException("Docelowy profil konta nie istnieje."));
        AppUser user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalStateException("Konto przejmującego nie istnieje."));

        String oldGuestAlias = a != null ? a.getAlias() : null;
        String oldUserAlias = b.getAlias();
        String targetAlias = (chosenAlias != null && !chosenAlias.isBlank())
                ? aliasPolicyService.validateAlias(chosenAlias)
                : aliasPolicyService.validateAlias(oldUserAlias != null ? oldUserAlias : oldGuestAlias);

        if (a != null && oldGuestAlias != null && !oldGuestAlias.isBlank() && !targetAlias.equals(oldGuestAlias)) {
            leaguePlayerAliasService.preserveAlias(playerAId, oldGuestAlias);
        }
        if (oldUserAlias != null && !oldUserAlias.isBlank() && !targetAlias.equals(oldUserAlias)) {
            leaguePlayerAliasService.preserveAlias(playerBId, oldUserAlias);
        }

        if (hasText(user.getAvatarUrl())) {
            if (!user.getAvatarUrl().equals(b.getImageUrl())) {
                b.setImageUrl(user.getAvatarUrl());
                playerRepository.save(b);
            }
        } else if (!hasText(b.getImageUrl()) && a != null && hasText(a.getImageUrl())) {
            b.setImageUrl(a.getImageUrl());
            playerRepository.save(b);
        }

        remapReferences(playerAId, playerBId);
        if (recalcFrom != null) {
            recalcFrom.forEach(ratingHistoryService::recalculateHistoryFromMatch);
        }
        if (a != null) {
            playerRepository.delete(a);
        }
        aliasPolicyService.changeGlobalAlias(user, b, targetAlias);
        log.info("🔀 Scalono profil {} z {} (alias: {}, przeliczone ligi: {})", playerAId, playerBId,
                targetAlias, recalcFrom == null ? 0 : recalcFrom.size());
    }

    private void demoteExisting(String playerBId, String userId) {
        playerRepository.findById(playerBId).ifPresent(b -> {
            if (userId.equals(b.getUserId())) {
                playerLinkService.unlinkToGuest(b, userId);
            }
        });
    }

    private void assertAliasAvailable(Player a, String ignoredPlayerId, String userId, String chosenAlias) {
        boolean chosen = chosenAlias != null && !chosenAlias.isBlank();
        String alias = chosen ? chosenAlias.trim() : a.getAlias();
        String normalized = Player.normalizeAlias(alias);
        if (normalized == null || normalized.isBlank()) {
            throw new IllegalArgumentException("Alias profilu nie może być pusty.");
        }
        if (alias.length() > MAX_ALIAS_LENGTH) {
            throw new IllegalArgumentException("Alias może mieć maksymalnie " + MAX_ALIAS_LENGTH + " znaków.");
        }
        boolean taken = playerRepository.findByAliasNormalizedAndUserIdIsNotNull(normalized).stream()
                .anyMatch(p -> !p.getId().equals(a.getId()) && !p.getId().equals(ignoredPlayerId));
        if (taken || aliasPolicyService.isUserNameTaken(alias, userId)) {
            throw new AliasTakenException("Alias \"" + alias + "\" jest już zajęty przez inne konto - podaj inny alias (chosenAlias).");
        }
    }

    private Map<String, LocalDateTime> sharedLeagueRecalcStart(List<Match> matchesA, List<Match> matchesB) {
        Map<String, LocalDateTime> earliestA = earliestPerLeague(matchesA);
        Map<String, LocalDateTime> earliestB = earliestPerLeague(matchesB);
        Set<String> shared = new HashSet<>(earliestA.keySet());
        shared.retainAll(earliestB.keySet());

        Map<String, LocalDateTime> result = new HashMap<>();
        for (String leagueId : shared) {
            LocalDateTime a = earliestA.get(leagueId);
            LocalDateTime b = earliestB.get(leagueId);
            result.put(leagueId, a.isBefore(b) ? a : b);
        }
        return result;
    }

    private Map<String, LocalDateTime> earliestPerLeague(List<Match> matches) {
        Map<String, LocalDateTime> earliest = new HashMap<>();
        for (Match m : matches) {
            if (m.getLeagueId() == null || m.getLeagueId().isBlank()) {
                continue;
            }
            LocalDateTime created = m.getCreatedAt() != null ? m.getCreatedAt() : EPOCH;
            earliest.merge(m.getLeagueId(), created, (x, y) -> x.isBefore(y) ? x : y);
        }
        return earliest;
    }

    private boolean involves(Match match, String playerId) {
        return sideInvolves(match.getHomeSide(), playerId) || sideInvolves(match.getAwaySide(), playerId);
    }

    private boolean sideInvolves(Match.MatchSide side, String playerId) {
        return side != null && side.getPlayers() != null
                && side.getPlayers().stream().anyMatch(p -> playerId.equals(p.getPlayerId()));
    }

    /** Przepina wszystkie referencje playerId (patrz PLAN_PLAYER_USER 1.4) z jednego profilu na drugi. */
    private void remapReferences(String from, String to) {
        for (String side : List.of("homeSide", "awaySide")) {
            mongoTemplate.updateMulti(
                    Query.query(Criteria.where(side + ".players.playerId").is(from)),
                    new Update().set(side + ".players.$[p].playerId", to)
                            .filterArray(Criteria.where("p.playerId").is(from)),
                    Match.class);
        }
        mongoTemplate.updateMulti(
                Query.query(Criteria.where("playerId").is(from)),
                new Update().set("playerId", to),
                PlayerRatingHistory.class);

        Query presentQuery = Query.query(Criteria.where("presentPlayerIds").is(from));
        mongoTemplate.updateMulti(presentQuery, new Update().addToSet("presentPlayerIds", to), Matchweek.class);
        mongoTemplate.updateMulti(presentQuery, new Update().pull("presentPlayerIds", from), Matchweek.class);

        mongoTemplate.updateMulti(
                Query.query(Criteria.where("linkedPlayerId").is(from)),
                new Update().set("linkedPlayerId", to),
                SupportThread.class);

        // Aliasy ligowe: unikalny indeks {leagueId, playerId} - najpierw usuwamy kolidujące wpisy źródła
        List<String> leaguesWithTarget = mongoTemplate.findDistinct(
                Query.query(Criteria.where("playerId").is(to)), "leagueId", LEAGUE_ALIASES_COLLECTION, String.class);
        if (leaguesWithTarget != null && !leaguesWithTarget.isEmpty()) {
            mongoTemplate.remove(
                    Query.query(Criteria.where("playerId").is(from).and("leagueId").in(leaguesWithTarget)),
                    LEAGUE_ALIASES_COLLECTION);
        }
        mongoTemplate.updateMulti(
                Query.query(Criteria.where("playerId").is(from)),
                new Update().set("playerId", to),
                LEAGUE_ALIASES_COLLECTION);
    }
}
