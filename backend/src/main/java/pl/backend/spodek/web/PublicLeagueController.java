package pl.backend.spodek.web;

import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pl.backend.spodek.dto.LeaguePlayerDtos.SharedLeaguePreview;
import pl.backend.spodek.service.LeagueService;

@RestController
@RequestMapping("/api/public/leagues")
@RequiredArgsConstructor
public class PublicLeagueController {

    private final LeagueService leagueService;

    @GetMapping("/share/{shareCode}")
    public SharedLeaguePreview getSharedLeaguePreview(@PathVariable String shareCode) {
        return leagueService.getSharedLeaguePreview(shareCode);
    }
}