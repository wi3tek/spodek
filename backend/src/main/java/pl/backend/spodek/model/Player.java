package pl.backend.spodek.model;

import lombok.Data;
import lombok.EqualsAndHashCode;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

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

    @Indexed(sparse = true)
    private String userId;   // null dla gościa kanapowego

    public static String normalizeAlias(String rawAlias) {
        return rawAlias == null ? null : rawAlias.trim().toLowerCase(Locale.ROOT);
    }

    public void syncAliasNormalized() {
        this.aliasNormalized = normalizeAlias(this.alias);
    }
}
