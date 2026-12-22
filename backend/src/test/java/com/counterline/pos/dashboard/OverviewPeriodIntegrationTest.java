package com.counterline.pos.dashboard;

import com.counterline.pos.TestRegister;
import com.counterline.pos.TestcontainersConfiguration;
import com.counterline.pos.auth.DashboardUser;
import com.counterline.pos.auth.PinHasher;
import com.counterline.pos.outlet.OutletProperties;
import com.counterline.pos.staff.Staff;
import com.counterline.pos.staff.StaffRepository;
import com.counterline.pos.staff.StaffRole;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The Overview's relative periods are counted from today in the business time zone. The clock here
 * stands at 23:59:45 UTC on 20 December, already the 21st in Kuala Lumpur.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
@Sql("/catalog-fixture.sql")
class OverviewPeriodIntegrationTest {

    private static final Instant NOW = Instant.parse("2026-12-20T23:59:45Z");

    @Autowired
    MockMvc mockMvc;
    @Autowired
    JdbcTemplate jdbc;
    @Autowired
    NamedParameterJdbcTemplate namedJdbc;
    @Autowired
    DashboardService dashboard;
    @Autowired
    OutletProperties outletSettings;
    @Autowired
    StaffRepository staffRepository;
    @Autowired
    PinHasher pinHasher;

    @BeforeEach
    void noSales() {
        jdbc.execute("TRUNCATE login_throttle, staff, customer RESTART IDENTITY CASCADE"); // also registers and orders
    }

    @Test
    void aSaleMadeBeforeEightInTheMorningIsInThatDaysTodayNotTheUtcDates() throws Exception {
        Long cashier = staffRepository.save(new Staff("Test Cashier", pinHasher.hash("123456"), StaffRole.STAFF, 1L)).getId();
        TestRegister.open(jdbc, cashier);
        mockMvc.perform(post("/api/v1/orders").with(jwt().jwt(token -> token.claim("outlet", 1L).subject(cashier.toString())))
                .contentType(MediaType.APPLICATION_JSON).content("""
                        {"clientRequestId":"%s","lines":[{"itemId":1,"quantity":1}],
                         "payments":[{"paymentMethodId":2,"reference":"ref","amount":16.00}]}""".formatted(UUID.randomUUID())))
                .andExpect(status().isCreated());
        // 07:59:40 on the 21st in Kuala Lumpur, still the 20th in UTC.
        jdbc.update("UPDATE sale_order SET created_at = '2026-12-20T23:59:40Z', closed_at = '2026-12-20T23:59:40Z'");

        var today = serviceAt(NOW).overview(headOffice(), RelativePeriod.TODAY, 1L);
        var yesterday = serviceAt(NOW).overview(headOffice(), RelativePeriod.YESTERDAY, 1L);

        assertThat(today.current().orders()).isEqualTo(1);
        assertThat(today.current().netSales()).isEqualByComparingTo("16.00");
        assertThat(yesterday.current().orders()).isZero();
    }

    @ParameterizedTest
    @CsvSource({
            "today,     2026-12-21, 2026-12-21",
            "yesterday, 2026-12-20, 2026-12-20",
            "7d,        2026-12-15, 2026-12-21",
            "30d,       2026-11-22, 2026-12-21",
            "month,     2026-12-01, 2026-12-21",
    })
    void periodsAreCountedFromTheBusinessDateNotTheUtcDate(String period, LocalDate from, LocalDate to) {
        var overview = serviceAt(NOW).overview(headOffice(), RelativePeriod.of(period), 1L);

        assertThat(overview.from()).isEqualTo(from);
        assertThat(overview.to()).isEqualTo(to);
    }

    @ParameterizedTest
    @CsvSource({
            // 00:30 on New Year's Day in Kuala Lumpur, still 31 December in UTC.
            "today,     2026-12-31T16:30:00Z, 2027-01-01, 2027-01-01",
            "yesterday, 2026-12-31T16:30:00Z, 2026-12-31, 2026-12-31",
            "7d,        2026-12-31T16:30:00Z, 2026-12-26, 2027-01-01",
            "month,     2026-12-31T16:30:00Z, 2027-01-01, 2027-01-01",
    })
    void periodsCrossMonthAndYearEnds(String period, Instant now, LocalDate from, LocalDate to) {
        var overview = serviceAt(now).overview(headOffice(), RelativePeriod.of(period), 1L);

        assertThat(overview.from()).isEqualTo(from);
        assertThat(overview.to()).isEqualTo(to);
    }

    @Test
    void todayTurnsOverAtMidnightInTheBusinessZone() {
        Instant midnight = LocalDate.of(2026, 12, 21).atStartOfDay(ZoneId.of("Asia/Kuala_Lumpur")).toInstant();

        assertThat(serviceAt(midnight.minusMillis(1)).overview(headOffice(), RelativePeriod.TODAY, 1L).from())
                .isEqualTo(LocalDate.of(2026, 12, 20));
        assertThat(serviceAt(midnight).overview(headOffice(), RelativePeriod.TODAY, 1L).from())
                .isEqualTo(LocalDate.of(2026, 12, 21));
    }

    @Test
    void theApiTakesAPeriodOrDatesButNotBoth() throws Exception {
        String today = LocalDate.now(outletSettings.timeZone()).toString();

        String body = mockMvc.perform(get("/api/v1/dashboard/overview").param("period", "today").with(admin()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        // Either date, should midnight pass during the request.
        assertThat(JsonPath.<String>read(body, "$.from"))
                .isIn(today, LocalDate.now(outletSettings.timeZone()).toString())
                .isEqualTo(JsonPath.<String>read(body, "$.to"));
        mockMvc.perform(get("/api/v1/dashboard/overview").param("period", "today").param("from", today).with(admin()))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/v1/dashboard/overview").param("period", "fortnight").with(admin()))
                .andExpect(status().isBadRequest());
    }

    private SalesOverviewService serviceAt(Instant instant) {
        return new SalesOverviewService(dashboard, namedJdbc, outletSettings, Clock.fixed(instant, ZoneOffset.UTC));
    }

    private static DashboardUser headOffice() {
        return DashboardUser.of(Jwt.withTokenValue("test").header("alg", "none").subject("admin-1")
                .claim("role", "ADMIN").claim("channel", "dashboard").build());
    }

    private static org.springframework.test.web.servlet.request.RequestPostProcessor admin() {
        return jwt().jwt(token -> token.claim("role", "ADMIN").subject("admin-1").claim("channel", "dashboard"))
                .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"));
    }
}
