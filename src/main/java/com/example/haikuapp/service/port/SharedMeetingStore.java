package com.example.haikuapp.service.port;

import java.time.LocalDate;
import java.util.List;
import java.util.function.Consumer;

public interface SharedMeetingStore {
    List<Meeting> meetings();
    void create(String name, LocalDate date, String theme);
    List<Entry> entries(long meetingId, String browserHash);
    void submit(long meetingId, String browserHash, String submissionKey, String text);
    void revise(long meetingId, long entryId, String browserHash, String text);
    PrintSheet output(long meetingId, Consumer<List<Long>> shuffle);

    record Meeting(long id, String name, LocalDate date, String theme) {}
    record Entry(long id, String text) {}
    record Slot(int number, String text) {}
    record PrintSheet(Meeting meeting, List<Slot> slots) {}
}
