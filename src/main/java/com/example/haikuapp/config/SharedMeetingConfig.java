package com.example.haikuapp.config;

import com.example.haikuapp.service.SharedMeetingService;
import com.example.haikuapp.service.port.SharedMeetingStore;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class SharedMeetingConfig {
    @Bean
    SharedMeetingService sharedMeetingService(SharedMeetingStore store) {
        return new SharedMeetingService(store);
    }
}
