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

    private String image; // dawniej IMAGE (URL / nazwa pliku)
    private boolean uniqueTeams;

    private Integer minPlayerMatchAmount; // NOWE: Minimalna liczba meczów
    private Integer leagueSeasonCount;
    private String logoUrl;

    private Set<String> editorUserIds = new HashSet<>();

    public Set<String> getEditorUserIdsSafe() {
        if (editorUserIds == null) {
            editorUserIds = new HashSet<>();
        }
        return editorUserIds;
    }
}