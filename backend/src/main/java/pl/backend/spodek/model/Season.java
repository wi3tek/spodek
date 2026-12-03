package pl.backend.spodek.model;

import lombok.Data;
import lombok.EqualsAndHashCode;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.Set;

// pl.backend.spodek.model.Season
@Document(collection = "seasons")
@Data
@EqualsAndHashCode(callSuper = true)
public class Season extends BaseDocument {

    @Id
    private String id;
    private String name;     // np. "Wiosna 2026", "Edycja Kawalerska"
    @Indexed
    private String leagueId; // Klucz do ligi
    private String status;   // ACTIVE, FINISHED

    @Indexed(unique = true, sparse = true)
    private String liveCode;

    private LocalDateTime startDate;
    private LocalDateTime endDate;
    private LocalDateTime lastMatchAt;

    private String image; // dawniej IMAGE (URL / nazwa pliku)
    private boolean uniqueTeams;

    private Integer minPlayerMatchAmount; // NOWE: Minimalna liczba meczów
    private Integer leagueSeasonCount;
    private String logoUrl;
    private String matchmakingMode; // FAIR_MIX (domyślny), SEASON_RESET, ROTATION_ONLY, BALANCED_ELO

    public static final String STATUS_ACTIVE = "ACTIVE";
    public static final String STATUS_FINISHED = "FINISHED";

    public static final String MATCHMAKING_FAIR_MIX = "FAIR_MIX";
    public static final String MATCHMAKING_SEASON_RESET = "SEASON_RESET";
    public static final String MATCHMAKING_ROTATION_ONLY = "ROTATION_ONLY";
    public static final String MATCHMAKING_BALANCED_ELO = "BALANCED_ELO";

    private Set<String> editorUserIds = new HashSet<>();

    public String getEffectiveMatchmakingMode() {
        if (MATCHMAKING_SEASON_RESET.equalsIgnoreCase(matchmakingMode)) return MATCHMAKING_SEASON_RESET;
        if (MATCHMAKING_ROTATION_ONLY.equalsIgnoreCase(matchmakingMode)) return MATCHMAKING_ROTATION_ONLY;
        if (MATCHMAKING_BALANCED_ELO.equalsIgnoreCase(matchmakingMode)) return MATCHMAKING_BALANCED_ELO;
        return MATCHMAKING_FAIR_MIX;
    }

    public Set<String> getEditorUserIdsSafe() {
        if (editorUserIds == null) {
            editorUserIds = new HashSet<>();
        }
        return editorUserIds;
    }
}