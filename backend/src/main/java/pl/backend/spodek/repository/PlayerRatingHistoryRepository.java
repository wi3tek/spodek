package pl.backend.spodek.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;
import pl.backend.spodek.model.PlayerRatingHistory;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface PlayerRatingHistoryRepository extends MongoRepository<PlayerRatingHistory, String> {

    Optional<PlayerRatingHistory> findFirstByLeagueIdAndPlayerIdOrderByLastMatchAtDesc(String leagueId, String playerId);

    void deleteByLeagueIdAndLastMatchAtGreaterThanEqual(String leagueId, LocalDateTime changeTime);

    List<PlayerRatingHistory> findByLeagueIdOrderByLastMatchAtAsc(String leagueId);

    List<PlayerRatingHistory> findByLeagueIdAndMatchFormatOrderByLastMatchAtAsc(String leagueId, String matchFormat);

    @Query(value = "{ 'leagueId': ?0, '$or': [ { 'matchFormat': ?1 }, { 'matchFormat': null } ] }", sort = "{ 'lastMatchAt': 1 }")
    List<PlayerRatingHistory> findByLeagueIdAndFormatOrLegacyDefaultOrderByLastMatchAtAsc(String leagueId, String matchFormat);

    List<PlayerRatingHistory> findByLeagueIdAndPlayerIdOrderByLastMatchAtAsc(String leagueId, String playerId);

    List<PlayerRatingHistory> findByLeagueIdInAndPlayerIdOrderByLastMatchAtAsc(Collection<String> leagueIds, String playerId);

    List<PlayerRatingHistory> findByLeagueIdAndPlayerIdInOrderByLastMatchAtAsc(String leagueId, Collection<String> playerIds);

    void deleteByLeagueId(String leagueId);

    Optional<PlayerRatingHistory> findFirstByLeagueIdAndMatchFormatAndPlayerIdOrderByLastMatchAtDesc(String leagueId, String matchFormat, String playerId);
}

