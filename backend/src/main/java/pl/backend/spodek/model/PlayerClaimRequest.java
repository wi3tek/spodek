package pl.backend.spodek.model;

import lombok.Data;
import lombok.EqualsAndHashCode;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;
import java.util.Map;

/** Prośba o przejęcie profilu gościa (Player A) przez konto użytkownika. TTL logiczny: 7 dni. */
@Document(collection = "player_claim_requests")
@Data
@EqualsAndHashCode(callSuper = true)
public class PlayerClaimRequest extends BaseDocument {

    public static final String DIRECTION_PUSH = "PUSH"; // opiekun -> znajomy (akceptuje claimant)
    public static final String DIRECTION_PULL = "PULL"; // znajomy -> opiekun (akceptuje opiekun)

    public static final String STATUS_PENDING = "PENDING";
    public static final String STATUS_ACCEPTED = "ACCEPTED";
    public static final String STATUS_REJECTED = "REJECTED";
    public static final String STATUS_CANCELLED = "CANCELLED";
    public static final String STATUS_EXPIRED = "EXPIRED";
    public static final String STATUS_MERGING = "MERGING";
    public static final String STATUS_BLOCKED = "BLOCKED";

    public static final String RESOLUTION_LINKED = "LINKED";
    public static final String RESOLUTION_B_DELETED_EMPTY = "B_DELETED_EMPTY";
    public static final String RESOLUTION_MERGED_DISJOINT = "MERGED_DISJOINT";
    public static final String RESOLUTION_MERGED_RECALC = "MERGED_RECALC";
    public static final String RESOLUTION_SWAPPED = "SWAPPED";

    public static final int VALIDITY_DAYS = 7;

    @Id
    private String id;

    private String playerId;   // Player_A (gość)
    private String playerBId;  // dotychczasowy profil claimanta (null, jeśli brak)
    private String direction;
    private String managerUserId;
    private String claimantUserId;
    private String status;
    private String resolution;
    private String chosenAlias;
    private LocalDateTime expiresAt;
    private LocalDateTime resolvedAt;

    // Zapisane przed scalaniem (status MERGING), by wznowienie po awarii przeliczyło te same ligi
    private Map<String, LocalDateTime> recalcFrom;
}
