package pl.backend.spodek.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import pl.backend.spodek.model.Friendship;

import java.util.List;
import java.util.Optional;

public interface FriendshipRepository extends MongoRepository<Friendship, String> {

    Optional<Friendship> findByPairKey(String pairKey);

    List<Friendship> findByRequesterIdOrRecipientId(String requesterId, String recipientId);
}
