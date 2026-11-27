package pl.backend.spodek.web;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import pl.backend.spodek.dto.SupportDtos;
import pl.backend.spodek.service.SupportService;

import java.util.List;

@RestController
@RequestMapping("/api/support/threads")
@RequiredArgsConstructor
public class SupportController {

    private final SupportService supportService;

    @GetMapping("/my")
    public List<SupportDtos.SupportThreadResponse> getMyThreads() {
        return supportService.getMyThreads();
    }

    @PostMapping("/my")
    public SupportDtos.SupportThreadResponse createMyThread(@Valid @RequestBody SupportDtos.CreateThreadRequest request) {
        return supportService.createMyThread(request);
    }

    @PostMapping("/{threadId}/messages")
    public SupportDtos.SupportThreadResponse replyToThread(
            @PathVariable String threadId,
            @Valid @RequestBody SupportDtos.ReplyRequest request
    ) {
        return supportService.replyToMyThread(threadId, request);
    }
}
