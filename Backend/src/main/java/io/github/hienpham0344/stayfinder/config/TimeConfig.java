package io.github.hienpham0344.stayfinder.config;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import java.time.Clock;

@Configuration
public class TimeConfig {
    @Configuration(proxyBeanMethods = false)
    @EnableScheduling
    @ConditionalOnProperty(name = "stayfinder.scheduling.enabled", havingValue = "true", matchIfMissing = true)
    static class Scheduling {}

    @Bean
    Clock clock() { return Clock.systemUTC(); }
}
