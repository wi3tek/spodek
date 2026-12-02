package pl.backend.spodek.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;

@Document(collection = "friendships")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode(callSuper = true)
public class Friendship extends BaseDocument {

    public static final String STATUS_PENDING = "PENDING";
    public static final String STATUS_ACCEPTED = "ACCEPTED";

    @Id
    private String id;

    @Indexed
    private String requesterId;

    @Indexed
    private String recipientId;

    // Deterministyczna para minId:maxId zapobiegająca duplikatom zaproszeń w obie strony
    private String pairKey;

    private String status; // "PENDING" | "ACCEPTED"

    private LocalDateTime acceptedAt;

    public static String buildPairKey(String userA, String userB) {
        if (userA == null || userB == null) {
            throw new IllegalArgumentException("Identyfikatory użytkowników są wymagane.");
        }
        return userA.compareTo(userB) <= 0 ? userA + ":" + userB : userB + ":" + userA;
    }
}
