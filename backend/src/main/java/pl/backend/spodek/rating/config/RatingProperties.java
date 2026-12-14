package pl.backend.spodek.rating.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

import java.math.BigDecimal;

@Data
@Configuration
@ConfigurationProperties(prefix = "rating")
public class RatingProperties {

    public static final int DEFAULT_PROVISIONAL_THRESHOLD = 10;

    private BigDecimal defaultStartRating = BigDecimal.valueOf(1000);
    private BigDecimal matchWeightIndexDefault = BigDecimal.valueOf(20);
    private BigDecimal ratingDifferenceIndex = BigDecimal.valueOf(400);

    private int provisionalMatchesThreshold = 10;
    private BigDecimal kProvisional = BigDecimal.valueOf(40);
    private int intermediateMatchesThreshold = 25;
    private BigDecimal kIntermediate = BigDecimal.valueOf(28);
    private int veteranMatchesThreshold = 100;
    private BigDecimal kVeteran = BigDecimal.valueOf(18);
    private BigDecimal kMaster = BigDecimal.valueOf(15);

    private int recalibrationBreakDays = 180;
    private int recalibrationMatchesCount = 5;
    private BigDecimal recalibrationMinK = BigDecimal.valueOf(30);

}