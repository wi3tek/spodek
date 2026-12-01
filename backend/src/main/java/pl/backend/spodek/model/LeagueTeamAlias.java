package pl.backend.spodek.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.mapping.Document;

/**
 * Alias (przezwisko) drużyny przypisany wyłącznie do konkretnej ligi,
 * dzięki czemu globalny słownik drużyn pozostaje wspólny i niezmienny.
 */
@Document(collection = "league_team_aliases")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode(callSuper = true)
@CompoundIndex(name = "league_team_alias_idx", def = "{'leagueId': 1, 'teamId': 1}", unique = true)
public class LeagueTeamAlias extends BaseDocument {

    @Id
    private String id;
    private String leagueId;
    private String teamId;
    private String alias;
}
