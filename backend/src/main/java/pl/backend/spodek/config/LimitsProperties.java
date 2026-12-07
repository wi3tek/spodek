package pl.backend.spodek.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Data
@Component
@ConfigurationProperties(prefix = "app.limits")
public class LimitsProperties {

    private int freeMaxGuests = 10;
    private int proMaxGuests = 100;
}
