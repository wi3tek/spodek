package pl.backend.spodek.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;
import pl.backend.spodek.model.PlayerRatingHistory;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface PlayerRatingHistoryRepository extends MongoRepository<PlayerRatingHistory, String> {

    Optional<PlayerRatingHistory> findFirstByLeagueIdAndPlayerIdOrderByCreatedAtDesc(String leagueId, String playerId);

    void deleteByLeagueIdAndCreatedAtGreaterThanEqual(String league, LocalDateTime changeTime);

    List<PlayerRatingHistory> findByLeagueIdOrderByCreatedAtAsc(String leagueId);

    List<PlayerRatingHistory> findByLeagueIdAndMatchFormatOrderByCreatedAtAsc(String leagueId, String matchFormat);

    @Query(value = "{ 'leagueId': ?0, '$or': [ { 'matchFormat': ?1 }, { 'matchFormat': null } ] }", sort = "{ 'createdAt': 1 }")
    List<PlayerRatingHistory> findByLeagueIdAndFormatOrLegacyDefaultOrderByCreatedAtAsc(String leagueId, String matchFormat);

    List<PlayerRatingHistory> findByLeagueIdAndPlayerIdOrderByCreatedAtAsc(String leagueId, String playerId);

    List<PlayerRatingHistory> findByLeagueIdInAndPlayerIdOrderByCreatedAtAsc(Collection<String> leagueIds, String playerId);

    List<PlayerRatingHistory> findByLeagueIdAndPlayerIdInOrderByCreatedAtAsc(String leagueId, Collection<String> playerIds);

    void deleteByLeagueId(String leagueId);

    Optional<PlayerRatingHistory> findFirstByLeagueIdAndMatchFormatAndPlayerIdOrderByCreatedAtDesc(String leagueId, String matchFormat, String playerId);

}
