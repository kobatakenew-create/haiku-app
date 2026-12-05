CREATE TABLE IF NOT EXISTS shared_meetings (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    meeting_date DATE NOT NULL,
    theme VARCHAR(100),
    needs_shuffle BOOLEAN NOT NULL DEFAULT FALSE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS shared_meeting_entries (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    meeting_id BIGINT NOT NULL,
    browser_hash CHAR(64) NOT NULL,
    submission_key CHAR(36) NOT NULL,
    poem VARCHAR(20),
    print_number INT,
    CONSTRAINT fk_shared_entries_meeting FOREIGN KEY (meeting_id) REFERENCES shared_meetings (id),
    CONSTRAINT uq_shared_entries_submission UNIQUE (meeting_id, browser_hash, submission_key),
    CONSTRAINT uq_shared_entries_print_number UNIQUE (meeting_id, print_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
