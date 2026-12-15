package pl.backend.spodek.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import pl.backend.spodek.model.PlayerClaimRequest;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface PlayerClaimRequestRepository extends MongoRepository<PlayerClaimRequest, String> {

    List<PlayerClaimRequest> findByClaimantUserIdAndStatus(String claimantUserId, String status);

    boolean existsByClaimantUserIdAndStatusIn(String claimantUserId, Collection<String> statuses);

    List<PlayerClaimRequest> findByManagerUserIdAndStatus(String managerUserId, String status);

    List<PlayerClaimRequest> findByPlayerIdAndClaimantUserIdAndStatus(String playerId, String claimantUserId, String status);

    List<PlayerClaimRequest> findByPlayerIdAndStatus(String playerId, String status);

    Optional<PlayerClaimRequest> findFirstByPlayerIdAndStatusOrderByResolvedAtDesc(String playerId, String status);
}
