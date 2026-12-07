package pl.backend.spodek.model;

import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

@Document(collection = "app_settings")
@Data
public class AppSettings {
    public static final String GLOBAL_ID = "global";

    @Id
    private String id = GLOBAL_ID;
    private boolean useTeamShield;
}
