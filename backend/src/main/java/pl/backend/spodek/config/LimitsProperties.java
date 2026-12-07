package pl.backend.spodek.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import pl.backend.spodek.model.AppUser;

@Data
@Component
@ConfigurationProperties(prefix = "app.limits")
public class LimitsProperties {

    private int freeMaxOwnedLeagues = 1;
    private int proMaxOwnedLeagues = 20;

    private int freeMaxSeasonsPerLeague = 3;
    private int proMaxSeasonsPerLeague = 50;

    private int freeMaxLeagueRoster = 16;
    private int proMaxLeagueRoster = 100;

    private int freeMaxGuests = 10;
    private int proMaxGuests = 100;

    private int freeMaxEditorsPerSeason = 1;
    private int proMaxEditorsPerSeason = 10;

    private int freeMaxMatchesPerDay = 30;
    private int proMaxMatchesPerDay = 200;

    public PlanLimits forPlan(String effectivePlan) {
        boolean pro = AppUser.PLAN_PRO.equals(effectivePlan);
        return new PlanLimits(
                pro ? proMaxOwnedLeagues : freeMaxOwnedLeagues,
                pro ? proMaxSeasonsPerLeague : freeMaxSeasonsPerLeague,
                pro ? proMaxLeagueRoster : freeMaxLeagueRoster,
                pro ? proMaxGuests : freeMaxGuests,
                pro ? proMaxEditorsPerSeason : freeMaxEditorsPerSeason,
                pro ? proMaxMatchesPerDay : freeMaxMatchesPerDay
        );
    }

    public record PlanLimits(
            int maxOwnedLeagues,
            int maxSeasonsPerLeague,
            int maxLeagueRoster,
            int maxGuests,
            int maxEditorsPerSeason,
            int maxMatchesPerDay
    ) {}
}
