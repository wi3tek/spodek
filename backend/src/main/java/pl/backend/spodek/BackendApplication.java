package pl.backend.spodek;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.context.annotation.Bean;
import org.springframework.scheduling.annotation.EnableScheduling;
import pl.backend.spodek.rating.service.RatingHistoryService;
import pl.backend.spodek.repository.LeagueRepository;

import java.time.LocalDateTime;

@SpringBootApplication
@EnableCaching
@EnableScheduling
public class BackendApplication {

	public static void main(String[] args) {
		SpringApplication.run(BackendApplication.class, args);
	}

	@Bean
    ApplicationRunner recalculateEloRunner(
            RatingHistoryService ratingHistoryService,
            LeagueRepository leagueRepository,
            @Value("${RECALCULATE_ELO:false}") boolean recalculateElo
    ) {
        return args -> {
            if (!recalculateElo) return;
            leagueRepository.findAll().forEach( league ->
                    ratingHistoryService.recalculateHistoryFromMatch(
                            league.getId(), LocalDateTime.of( 1970, 1, 1, 0, 0 ) ) );
        };
    }
}
