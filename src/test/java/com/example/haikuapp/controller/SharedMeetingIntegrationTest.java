package com.example.haikuapp.controller;

import com.example.haikuapp.IsolatedDatabaseTest;
import com.example.haikuapp.service.SharedMeetingService;
import com.example.haikuapp.service.port.SharedMeetingStore.Slot;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@IsolatedDatabaseTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:shared-meetings;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.hikari.maximum-pool-size=5",
        "HAIKU_SHARED_PASSWORD=１２３４"
})
@Sql("/shared-meetings.sql")
class SharedMeetingIntegrationTest {
    private static final String API = "/api/shared-meetings";
    private static final String POSTING_KEY = "X-Posting-Key";
    private static final String BROWSER = "a".repeat(64);
    private static final String OTHER_BROWSER = "b".repeat(64);

    @Autowired WebApplicationContext context;
    @Autowired SharedMeetingService meetings;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @Test
    void sharedAccountKeepsEntriesPrivateAndOutputsOnlyNumbersAndPoems() throws Exception {
        var first = login();
        var second = login();

        mvc.perform(get(API)).andExpect(status().isUnauthorized());
        var ordinary = new MockHttpSession();
        ordinary.setAttribute("userId", Long.MAX_VALUE);
        mvc.perform(get(API).session(ordinary)).andExpect(status().isForbidden());
        mvc.perform(get("/api/session").session(first)).andExpect(status().isOk())
                .andExpect(jsonPath("$.sharedMeeting").value(true));
        mvc.perform(post(API).session(second).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"合同句会","date":"2026-12-05","theme":"冬"}
                                """))
                .andExpect(status().isNoContent());
        long meeting = meetings.meetings().stream().filter(row -> row.name().equals("合同句会"))
                .findFirst().orElseThrow().id();

        String entryKey = UUID.randomUUID().toString();
        String url = API + "/" + meeting + "/my-entries";
        for (int retry = 0; retry < 2; retry++) {
            mvc.perform(post(url).session(first).header(POSTING_KEY, BROWSER)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"text":"冬の空","submissionKey":"%s"}
                                    """.formatted(entryKey)))
                    .andExpect(status().isNoContent());
        }
        mvc.perform(get(url).session(second).header(POSTING_KEY, OTHER_BROWSER))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        var own = meetings.entries(meeting, BROWSER);
        assertEquals(1, own.size());
        long entry = own.getFirst().id();
        mvc.perform(put(url + "/" + entry).session(second).header(POSTING_KEY, OTHER_BROWSER)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"text\":\"変更\"}"))
                .andExpect(status().isNotFound());
        mvc.perform(delete(url + "/" + entry).session(second).header(POSTING_KEY, OTHER_BROWSER))
                .andExpect(status().isNotFound());
        mvc.perform(post(API + "/" + meeting + "/output").session(second))
                .andExpect(status().isOk()).andExpect(jsonPath("$.slots[0].number").value(1))
                .andExpect(jsonPath("$.slots[0].text").value("冬の空"))
                .andExpect(jsonPath("$.slots[0].id").doesNotExist())
                .andExpect(jsonPath("$.slots[0].browserHash").doesNotExist());
    }

    @Test
    void simultaneousSubmissionsAndOutputPreserveEveryEntry() throws Exception {
        long meeting = createMeeting("同時投稿");
        var sessions = new ArrayList<MockHttpSession>();
        for (int index = 0; index < 20; index++) sessions.add(login());
        var tasks = new ArrayList<Callable<Void>>();
        for (int index = 0; index < sessions.size(); index++) {
            int number = index;
            tasks.add(() -> {
                mvc.perform(post(API + "/" + meeting + "/my-entries").session(sessions.get(number))
                                .header(POSTING_KEY, "%064x".formatted(number + 1))
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {"text":"投句%d","submissionKey":"%s"}
                                        """.formatted(number, UUID.randomUUID())))
                        .andExpect(status().isNoContent());
                return null;
            });
        }
        tasks.add(() -> {
            mvc.perform(post(API + "/" + meeting + "/output").session(sessions.getFirst()))
                    .andExpect(status().isOk());
            return null;
        });
        try (var pool = Executors.newFixedThreadPool(tasks.size())) {
            for (var result : pool.invokeAll(tasks, 20, TimeUnit.SECONDS)) {
                result.get();
            }
        }
        var output = meetings.output(meeting);
        assertEquals(IntStream.rangeClosed(1, 20).boxed().toList(), output.slots().stream().map(Slot::number).toList());
        assertEquals(20, output.slots().stream().map(Slot::text).distinct().count());
        assertEquals(output, meetings.output(meeting));
    }

    @Test
    void editsAndWithdrawalsPreservePositionsUntilAnotherPoemIsSubmitted() {
        long meeting = createMeeting("句順の確認");
        submit(meeting, "一つ目");
        submit(meeting, "二つ目");
        var own = meetings.entries(meeting, BROWSER);
        var original = meetings.output(meeting);

        meetings.edit(meeting, own.getFirst().id(), BROWSER, "訂正した句");
        meetings.withdraw(meeting, own.getLast().id(), BROWSER);
        var revised = meetings.output(meeting);
        assertEquals(original.slots().stream().map(slot -> new Slot(slot.number(),
                "一つ目".equals(slot.text()) ? "訂正した句" : null)).toList(), revised.slots());

        submit(meeting, "追加した句");
        var next = meetings.output(meeting);
        assertEquals(2, next.slots().size());
        assertEquals(java.util.Set.of("訂正した句", "追加した句"),
                new java.util.HashSet<>(next.slots().stream().map(Slot::text).toList()));
        assertEquals(next, meetings.output(meeting));
    }

    private MockHttpSession login() throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"loginId\":\"ya\",\"password\":\"１２３４\",\"rememberMe\":false}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.sharedMeeting").value(true))
                .andReturn().getRequest().getSession(false);
    }

    private long createMeeting(String name) {
        meetings.create(name, LocalDate.of(2026, 12, 5), null);
        return meetings.meetings().stream().filter(row -> row.name().equals(name))
                .findFirst().orElseThrow().id();
    }

    private void submit(long meeting, String text) {
        meetings.submit(meeting, BROWSER, UUID.randomUUID().toString(), text);
    }
}
