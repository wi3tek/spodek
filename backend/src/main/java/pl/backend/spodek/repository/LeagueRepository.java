package pl.backend.spodek.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;
import pl.backend.spodek.model.League;

import java.util.List;
import java.util.Optional;

@Repository
public interface LeagueRepository extends MongoRepository<League, String> {

    long countByOwnerId(String ownerId);

    List<League> findByOwnerId(String ownerId);

    List<League> findByVisibilityIgnoreCase(String visibility);

    Optional<League> findByShareCodeIgnoreCase(String shareCode);

    boolean existsByShareCodeIgnoreCase(String shareCode);
}