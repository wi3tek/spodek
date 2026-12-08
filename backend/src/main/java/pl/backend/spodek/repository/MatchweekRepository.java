package pl.backend.spodek.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import pl.backend.spodek.model.Matchweek;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface MatchweekRepository extends MongoRepository<Matchweek, String> {

    List<Matchweek> findBySeasonId(String seasonId);

    Optional<Matchweek> findBySeasonIdAndMatchweek(String seasonId, int matchweek);

    void deleteBySeasonIdAndMatchweek(String seasonId, int matchweek);

    void deleteBySeasonId(String seasonId);

    void deleteBySeasonIdIn(Collection<String> seasonIds);
}
