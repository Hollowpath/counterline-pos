package com.counterline.pos.reports;

import com.counterline.pos.TestcontainersConfiguration;
import com.counterline.pos.outlet.OutletProperties;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.convention.TestBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The day the report screens open on is today in the business time zone. The clock here stands at 23:59:45 UTC on
 * 20 December, already the 21st in Kuala Lumpur.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
class BusinessDateIntegrationTest {

    private static final Instant NOW = Instant.parse("2026-12-20T23:59:45Z");

    @TestBean
    Clock clock;
    @Autowired
    MockMvc mockMvc;

    static Clock clock() {
        return Clock.fixed(NOW, ZoneOffset.UTC);
    }

    @Test
    void theTillAndTheDashboardAreGivenTheBusinessDateNotTheUtcDate() throws Exception {
        mockMvc.perform(get("/api/v1/reports/business-date").with(till()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.date").value("2026-12-21"));
        mockMvc.perform(get("/api/v1/dashboard/business-date").with(admin()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.date").value("2026-12-21"));
    }

    @Test
    void eachIsForItsOwnKindOfSignIn() throws Exception {
        mockMvc.perform(get("/api/v1/reports/business-date")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/dashboard/business-date")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/reports/business-date").with(admin())).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/dashboard/business-date").with(till())).andExpect(status().isForbidden());
    }

    @ParameterizedTest
    @CsvSource({
            "Asia/Kuala_Lumpur, 2026-12-21",
            "+08:00,            2026-12-21",
            "-01:00,            2026-12-20",
            "UTC,               2026-12-20",
    })
    void theZoneMayBeNamedOrAFixedOffset(String zone, LocalDate date) {
        var reports = new ReportService(null, new OutletProperties(ZoneId.of(zone), "60"), clock());

        assertThat(reports.businessDate().date()).isEqualTo(date);
    }

    private static RequestPostProcessor till() {
        return jwt().jwt(token -> token.claim("outlet", 1L).subject("1"));
    }

    private static RequestPostProcessor admin() {
        return jwt().jwt(token -> token.claim("role", "ADMIN").subject("admin-1").claim("channel", "dashboard"))
                .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"));
    }
}
