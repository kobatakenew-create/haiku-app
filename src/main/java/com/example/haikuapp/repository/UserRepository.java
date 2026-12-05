package com.example.haikuapp.repository;

import com.example.haikuapp.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;

public interface UserRepository extends JpaRepository<User, Long> {

    Optional<User> findByLoginId(String loginId);

    boolean existsByLoginId(String loginId);

    @Modifying
    @Transactional
    @Query("""
            UPDATE User u SET u.passwordHash = :replacement
            WHERE u.userId = :userId AND u.passwordHash = :currentHash
            """)
    int replacePasswordHash(@Param("userId") Long userId, @Param("currentHash") String currentHash,
                            @Param("replacement") String replacement);
}
