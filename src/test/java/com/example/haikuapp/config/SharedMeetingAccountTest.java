package com.example.haikuapp.config;

import com.example.haikuapp.IsolatedDatabaseTest;
import com.example.haikuapp.entity.User;
import com.example.haikuapp.repository.UserRepository;
import com.example.haikuapp.service.InvalidCredentialsException;
import com.example.haikuapp.service.UserLoginService;
import com.example.haikuapp.service.port.PasswordHasher;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.test.context.TestPropertySource;

import static org.junit.jupiter.api.Assertions.*;

@IsolatedDatabaseTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:shared-password;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "HAIKU_SHARED_PASSWORD="
})
class SharedMeetingAccountTest {
    @Autowired UserRepository users;
    @Autowired PasswordHasher passwords;
    @Autowired UserLoginService login;

    @Test
    void migratesOnlyTheSameDigitsAndPreservesTheAccountId() {
        String previousHash = passwords.hash("１２３４");
        Long userId = users.save(new User("ya", previousHash)).getUserId();
        var startup = new DefaultApplicationArguments();
        var wrongPassword = new SharedMeetingAccount(users, passwords, "5678");
        assertThrows(IllegalStateException.class, () -> wrongPassword.run(startup));
        assertEquals(previousHash, users.findById(userId).orElseThrow().getPasswordHash());

        var migration = new SharedMeetingAccount(users, passwords, "1234");
        migration.run(startup);
        assertTrue(migration.permits(userId));
        assertEquals(userId, login.login("ya", "1234").userId());
        assertThrows(InvalidCredentialsException.class, () -> login.login("ya", "１２３４"));

        String migratedHash = users.findById(userId).orElseThrow().getPasswordHash();
        migration.run(startup);
        assertEquals(migratedHash, users.findById(userId).orElseThrow().getPasswordHash());
    }
}
