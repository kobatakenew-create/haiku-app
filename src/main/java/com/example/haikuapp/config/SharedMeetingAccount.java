package com.example.haikuapp.config;

import com.example.haikuapp.entity.User;
import com.example.haikuapp.repository.UserRepository;
import com.example.haikuapp.service.port.PasswordHasher;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

@Component
public class SharedMeetingAccount implements ApplicationRunner {
    public static final String LOGIN_ID = "ya";

    private final UserRepository users;
    private final PasswordHasher passwords;
    private final String password;
    private volatile Long accountId;

    public SharedMeetingAccount(UserRepository users, PasswordHasher passwords,
                                @Value("${HAIKU_SHARED_PASSWORD:}") String password) {
        this.users = users;
        this.passwords = passwords;
        this.password = password;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (password.isEmpty()) {
            return;
        }
        if (!password.matches("[0-9]{4}|[０-９]{4}")) {
            throw new IllegalStateException("HAIKU_SHARED_PASSWORD must contain four digits of the same width");
        }

        User account = users.findByLoginId(LOGIN_ID)
                .orElseGet(() -> users.save(new User(LOGIN_ID, passwords.hash(password))));
        if (!LOGIN_ID.equals(account.getLoginId()) || !ensurePassword(account)) {
            throw new IllegalStateException("The shared meeting login ID is already in use");
        }
        accountId = account.getUserId();
    }

    private boolean ensurePassword(User account) {
        String currentHash = account.getPasswordHash();
        if (passwords.matches(password, currentHash)) {
            return true;
        }
        if (!password.matches("[0-9]{4}")) {
            return false;
        }

        // Only migrate an existing account whose password is still the full-width form of these digits.
        int[] fullWidthDigits = password.chars().map(digit -> digit + ('０' - '0')).toArray();
        String fullWidthPassword = new String(fullWidthDigits, 0, fullWidthDigits.length);
        if (!passwords.matches(fullWidthPassword, currentHash)) {
            return false;
        }
        if (users.replacePasswordHash(account.getUserId(), currentHash, passwords.hash(password)) == 1) {
            return true;
        }
        return users.findById(account.getUserId())
                .map(updated -> passwords.matches(password, updated.getPasswordHash())).orElse(false);
    }

    public boolean permits(Long userId) {
        return userId != null && userId.equals(accountId);
    }
}
