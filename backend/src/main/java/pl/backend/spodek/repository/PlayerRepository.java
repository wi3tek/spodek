package pl.backend.spodek.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import pl.backend.spodek.model.Player;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface PlayerRepository extends MongoRepository<Player, String> {

    List<Player> findByUserId(String userId);

    List<Player> findByUserIdIn(Collection<String> userIds);

    Optional<Player> findFirstByUserId(String userId);

    long countByUserId(String userId);

    long countByManagedByUserIdAndUserIdIsNull(String managedByUserId);

    List<Player> findByManagedByUserIdAndUserIdIsNull(String managedByUserId);

    List<Player> findByManagedByUserIdInAndUserIdIsNull(Collection<String> managedByUserIds);

    List<Player> findByUserIdIsNull();

    List<Player> findByPreviousManagedByUserIdAndUserIdIsNotNull(String previousManagedByUserId);

    List<Player> findByUserIdIsNotNull();

    List<Player> findByAliasNormalized(String aliasNormalized);

    List<Player> findByAliasNormalizedAndUserIdIsNotNull(String aliasNormalized);

    List<Player> findTop20ByAliasNormalizedContainingAndUserIdIsNotNull(String aliasNormalized);

    List<Player> findByAliasNormalizedAndManagedByUserId(String aliasNormalized, String managedByUserId);

    List<Player> findByAliasIgnoreCase(String alias);

    List<Player> findByLeagueId(String leagueId);

    List<Player> findByLeagueIdIsNull();

    Optional<Player> findByLeagueIdAndUserId(String leagueId, String userId);

    Optional<Player> findByLeagueIdAndAliasIgnoreCase(String leagueId, String alias);

    void deleteByLeagueId(String leagueId);
}
