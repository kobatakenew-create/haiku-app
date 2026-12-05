package com.example.haikuapp.controller;

import com.example.haikuapp.config.SharedMeetingAccount;
import com.example.haikuapp.service.SharedMeetingService;
import com.example.haikuapp.service.port.SharedMeetingStore.Entry;
import com.example.haikuapp.service.port.SharedMeetingStore.Meeting;
import com.example.haikuapp.service.port.SharedMeetingStore.PrintSheet;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/shared-meetings")
public class SharedMeetingController {
    private final SharedMeetingService meetings;
    private final SessionUserProvider sessions;
    private final SharedMeetingAccount account;

    public SharedMeetingController(SharedMeetingService meetings, SessionUserProvider sessions,
                                   SharedMeetingAccount account) {
        this.meetings = meetings;
        this.sessions = sessions;
        this.account = account;
    }

    @GetMapping
    public List<Meeting> list(HttpServletRequest request) {
        requireSharedAccount(request);
        return meetings.meetings();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void create(@RequestBody MeetingInput input, HttpServletRequest request) {
        requireSharedAccount(request);
        meetings.create(input.name(), input.date(), input.theme());
    }

    @GetMapping("/{meetingId}/my-entries")
    public ResponseEntity<List<Entry>> ownEntries(@PathVariable long meetingId,
                                  @RequestHeader("X-Posting-Key") String key, HttpServletRequest request) {
        requireSharedAccount(request);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(meetings.entries(meetingId, key));
    }

    @PostMapping("/{meetingId}/my-entries")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void submit(@PathVariable long meetingId, @RequestHeader("X-Posting-Key") String key,
                       @RequestBody Submission input, HttpServletRequest request) {
        requireSharedAccount(request);
        meetings.submit(meetingId, key, input.submissionKey(), input.text());
    }

    @PutMapping("/{meetingId}/my-entries/{entryId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void edit(@PathVariable long meetingId, @PathVariable long entryId,
                     @RequestHeader("X-Posting-Key") String key,
                     @RequestBody Edit input, HttpServletRequest request) {
        requireSharedAccount(request);
        meetings.edit(meetingId, entryId, key, input.text());
    }

    @DeleteMapping("/{meetingId}/my-entries/{entryId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void withdraw(@PathVariable long meetingId, @PathVariable long entryId,
                         @RequestHeader("X-Posting-Key") String key, HttpServletRequest request) {
        requireSharedAccount(request);
        meetings.withdraw(meetingId, entryId, key);
    }

    @PostMapping("/{meetingId}/output")
    public PrintSheet output(@PathVariable long meetingId, HttpServletRequest request) {
        requireSharedAccount(request);
        return meetings.output(meetingId);
    }

    private void requireSharedAccount(HttpServletRequest request) {
        if (!account.permits(sessions.requireUserId(request))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
    }

    public record MeetingInput(String name, LocalDate date, String theme) {}
    public record Submission(String text, String submissionKey) {}
    public record Edit(String text) {}
}
