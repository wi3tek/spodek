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
import java.util.LinkedHashSet;
import java.util.Set;

@Document(collection = "leagues")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode(callSuper = true)
public class League extends BaseDocument {

    public static final String VISIBILITY_PUBLIC = "PUBLIC";
    public static final String VISIBILITY_PRIVATE = "PRIVATE";

    @Id
    private String id;
    private String name;
    private String status;
    private String description;
    private String type; // np. "SEASON"
    private String logoUrl; // Nazwa pliku graficznego

    @Indexed
    private String ownerId;
    private String visibility; // "PUBLIC" | "PRIVATE"

    @Indexed(unique = true, sparse = true)
    private String shareCode;

    private LocalDateTime lastMatchAt;

    private String sportType; // null => EA_FC (dokumenty sprzed migracji)
    private String matchFormat; // null => TWO_VS_TWO (dokumenty sprzed Etapu 2A)

    @Builder.Default
    private Set<String> rosterPlayerIds = new LinkedHashSet<>();

    public Set<String> getRosterPlayerIdsSafe() {
        if (rosterPlayerIds == null) {
            rosterPlayerIds = new LinkedHashSet<>();
        }
        return rosterPlayerIds;
    }

    public SportType getEffectiveSportType() {
        return SportType.fromString(sportType);
    }

    public LeagueMatchFormat getEffectiveMatchFormat() {
        return LeagueMatchFormat.fromString(matchFormat);
    }

    public String getEffectiveVisibility() {
        return VISIBILITY_PUBLIC.equalsIgnoreCase(visibility) ? VISIBILITY_PUBLIC : VISIBILITY_PRIVATE;
    }
}