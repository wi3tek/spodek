package pl.backend.spodek.model;

import lombok.Data;
import lombok.EqualsAndHashCode;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;
import java.util.Locale;

@Document(collection = "players")
@Data
@EqualsAndHashCode(callSuper = true)
public class Player extends BaseDocument {

    @Id
    private String id;
    private String name;
    private String alias;

    // Indeks zakładany programowo w MongoIndexInitializer po migracji istniejących dokumentów
    private String aliasNormalized;

    private String imageUrl;

    private String leagueId; // Zawsze null w modelu wolnego strzelca (zachowane wyłącznie wstecznie)

    // null dla gościa kanapowego; unikalny partial index (userId: string) zakładany programowo w PlayerUserMigrationRunner
    private String userId;

    private String managedByUserId;          // opiekun gościa (zmienny); createdBy zostaje niezmienny
    private String previousUserId;           // dawny właściciel konta (po demotacji / odpięciu)
    private String previousManagedByUserId;  // dawny opiekun (okno cofnięcia transferu)
    private LocalDateTime claimedAt;

    public static String normalizeAlias(String rawAlias) {
        return rawAlias == null ? null : rawAlias.trim().toLowerCase(Locale.ROOT);
    }

    public void syncAliasNormalized() {
        this.aliasNormalized = normalizeAlias(this.alias);
    }
}
