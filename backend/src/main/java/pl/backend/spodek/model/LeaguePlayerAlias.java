package pl.backend.spodek.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

/**
 * Efektywna nazwa gracza w konkretnej lidze (nadpisuje globalny {@code Player.alias}).
 * Rekord powstaje leniwie - tylko gdy alias ligowy został ustawiony.
 * Indeks {leagueId, playerId} (unikalny) zakładany programowo w MongoIndexInitializer.
 */
@Document(collection = "league_player_aliases")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode(callSuper = true)
public class LeaguePlayerAlias extends BaseDocument {

    @Id
    private String id;
    private String leagueId;
    private String playerId;
    private String leagueAlias;
}
