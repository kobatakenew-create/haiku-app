package com.example.haikuapp.service;

import com.example.haikuapp.service.port.SharedMeetingStore;
import com.example.haikuapp.service.port.SharedMeetingStore.Entry;
import com.example.haikuapp.service.port.SharedMeetingStore.Meeting;
import com.example.haikuapp.service.port.SharedMeetingStore.PrintSheet;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.util.Collections;
import java.util.HexFormat;
import java.util.List;

public class SharedMeetingService {
    private final SharedMeetingStore store;
    private final SecureRandom random = new SecureRandom();

    public SharedMeetingService(SharedMeetingStore store) {
        this.store = store;
    }

    public List<Meeting> meetings() {
        return store.meetings();
    }

    public void create(String name, LocalDate date, String theme) {
        MeetingValidator.validateDate(date);
        store.create(MeetingValidator.normalizeName(name), date, MeetingValidator.normalizeTheme(theme));
    }

    public List<Entry> entries(long meetingId, String browserKey) {
        return store.entries(meetingId, browserHash(browserKey));
    }

    public void submit(long meetingId, String browserKey, String submissionKey, String text) {
        HaikuValidator.validateText(text);
        if (submissionKey == null || !submissionKey.matches("[0-9a-f-]{36}")) {
            throw new InvalidHaikuException("投稿番号が無効です");
        }
        store.submit(meetingId, browserHash(browserKey), submissionKey, text);
    }

    public void edit(long meetingId, long entryId, String browserKey, String text) {
        HaikuValidator.validateText(text);
        store.revise(meetingId, entryId, browserHash(browserKey), text);
    }

    public void withdraw(long meetingId, long entryId, String browserKey) {
        store.revise(meetingId, entryId, browserHash(browserKey), null);
    }

    public PrintSheet output(long meetingId) {
        return store.output(meetingId, ids -> Collections.shuffle(ids, random));
    }

    private String browserHash(String key) {
        if (key == null || !key.matches("[0-9a-f]{64}")) {
            throw new InvalidHaikuException("投稿したブラウザーを確認できません");
        }
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(key.getBytes(StandardCharsets.US_ASCII));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }
}
