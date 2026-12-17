package pl.backend.spodek.model;

import lombok.Data;
import lombok.EqualsAndHashCode;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

// pl.backend.spodek.model.Team
@Document(collection = "teams")
@Data
@EqualsAndHashCode(callSuper = true) // Ważne przy Lombok i dziedziczeniu!
public class Team extends BaseDocument {
    @Id
    private String id;
    @Indexed(unique = true, sparse = true)
    private Integer assetId;
    private String name;
    private String namePl;
    private String nameEn;
    private String alias;
    private Integer type; // 0=CLUB, 1=NATIONAL_TEAM, 2=WOMEN_CLUB, 3=WOMEN_NATIONAL_TEAM
    private String country; // kompatybilne pole EN (dla klubów i reprezentacji)
    private String countryPl;
    private String countryEn;
    private Continent continent;
    private String logoUrl; // opcjonalny bezpieczny URL zewnetrznego logo

    private Integer attackRating;
    private Integer midfieldRating;
    private Integer defenseRating;
    private Integer overallRating;

    private Double longitude;
    private Double latitude;
    private Integer internationalPrestige;

    private String primaryColor;
    private String secondaryColor;
    private String tertiaryColor;
    private String quaternaryColor;
    private String quinaryColor;
    private String shapeType;
    private String patternType;
    private String topElement;
    private String centerElement;
    private String topElementColor;
    private String centerElementColor;
    private String centerText;
    private String borderStyle;
    private Integer shieldVersion;

    public TeamType getEffectiveType() {
        return TeamType.fromCode(type);
    }
}