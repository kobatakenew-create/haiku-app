package com.example.haikuapp.infrastructure.persistence;

import com.example.haikuapp.service.MeetingHaikuNotFoundException;
import com.example.haikuapp.service.MeetingNotFoundException;
import com.example.haikuapp.service.port.SharedMeetingStore;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

@Repository
public class JdbcSharedMeetingStore implements SharedMeetingStore {
    private static final RowMapper<Meeting> MEETING = (row, index) -> new Meeting(
            row.getLong("id"), row.getString("name"),
            row.getObject("meeting_date", LocalDate.class), row.getString("theme")
    );

    private final JdbcTemplate jdbc;

    public JdbcSharedMeetingStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public List<Meeting> meetings() {
        return jdbc.query("SELECT * FROM shared_meetings ORDER BY meeting_date DESC, id DESC", MEETING);
    }

    @Override
    public void create(String name, LocalDate date, String theme) {
        jdbc.update("INSERT INTO shared_meetings (name, meeting_date, theme) VALUES (?, ?, ?)",
                name, date, theme);
    }

    @Override
    public List<Entry> entries(long meetingId, String browserHash) {
        return jdbc.query("""
                SELECT id, poem FROM shared_meeting_entries
                WHERE meeting_id = ? AND browser_hash = ? AND poem IS NOT NULL
                ORDER BY id
                """, (row, index) -> new Entry(row.getLong("id"), row.getString("poem")), meetingId, browserHash);
    }

    @Override
    @Transactional
    public void submit(long meetingId, String browserHash, String submissionKey, String text) {
        lockMeeting(meetingId);
        boolean alreadySaved = !jdbc.queryForList("""
                SELECT id FROM shared_meeting_entries
                WHERE meeting_id = ? AND browser_hash = ? AND submission_key = ?
                """, Long.class, meetingId, browserHash, submissionKey).isEmpty();
        if (alreadySaved) {
            return;
        }

        jdbc.update("""
                INSERT INTO shared_meeting_entries (meeting_id, browser_hash, submission_key, poem)
                VALUES (?, ?, ?, ?)
                """, meetingId, browserHash, submissionKey, text);
        jdbc.update("UPDATE shared_meetings SET needs_shuffle = TRUE WHERE id = ?", meetingId);
    }

    @Override
    @Transactional
    public void revise(long meetingId, long entryId, String browserHash, String text) {
        lockMeeting(meetingId);
        int updated = jdbc.update("""
                UPDATE shared_meeting_entries SET poem = ?
                WHERE meeting_id = ? AND id = ? AND browser_hash = ? AND poem IS NOT NULL
                """, text, meetingId, entryId, browserHash);
        if (updated == 0) {
            throw new MeetingHaikuNotFoundException();
        }
    }

    @Override
    @Transactional
    public PrintSheet output(long meetingId, Consumer<List<Long>> shuffle) {
        Meeting meeting = lockMeeting(meetingId);
        if (Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT needs_shuffle FROM shared_meetings WHERE id = ?", Boolean.class, meetingId))) {
            List<Long> ids = new ArrayList<>(jdbc.queryForList("""
                    SELECT id FROM shared_meeting_entries WHERE meeting_id = ? AND poem IS NOT NULL
                    """, Long.class, meetingId));
            shuffle.accept(ids);
            jdbc.update("UPDATE shared_meeting_entries SET print_number = NULL WHERE meeting_id = ?", meetingId);
            List<Object[]> updates = new ArrayList<>();
            for (int index = 0; index < ids.size(); index++) {
                updates.add(new Object[]{index + 1, ids.get(index)});
            }
            jdbc.batchUpdate("UPDATE shared_meeting_entries SET print_number = ? WHERE id = ?", updates);
            jdbc.update("UPDATE shared_meetings SET needs_shuffle = FALSE WHERE id = ?", meetingId);
        }

        List<Slot> slots = jdbc.query("""
                SELECT print_number, poem FROM shared_meeting_entries
                WHERE meeting_id = ? AND print_number IS NOT NULL
                ORDER BY print_number
                """, (row, index) -> new Slot(row.getInt("print_number"), row.getString("poem")), meetingId);
        return new PrintSheet(meeting, slots);
    }

    private Meeting lockMeeting(long meetingId) {
        // Posts, edits and print finalization must agree on a single snapshot of this meeting.
        return jdbc.query("SELECT * FROM shared_meetings WHERE id = ? FOR UPDATE", MEETING, meetingId)
                .stream().findFirst().orElseThrow(MeetingNotFoundException::new);
    }
}
