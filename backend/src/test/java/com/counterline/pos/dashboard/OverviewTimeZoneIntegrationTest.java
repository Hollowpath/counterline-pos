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
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The Overview's daily and hourly figures are grouped by PostgreSQL; whatever kind of business time
 * zone is configured, they must land on the date and hour java.time gives in it.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
@Sql("/catalog-fixture.sql")
class OverviewTimeZoneIntegrationTest {

    private static final Instant WINTER_SALE = Instant.parse("2026-01-15T23:30:00Z");
    private static final Instant SUMMER_SALE = Instant.parse("2026-07-15T23:30:00Z");
    private static final Instant REFUND = Instant.parse("2026-05-20T23:30:00Z");

    @Autowired
    MockMvc mockMvc;
    @Autowired
    JdbcTemplate jdbc;
    @Autowired
    NamedParameterJdbcTemplate namedJdbc;
    @Autowired
    DashboardService dashboard;
    @Autowired
    StaffRepository staffRepository;
    @Autowired
    PinHasher pinHasher;

    private Long cashier;

    @BeforeEach
    void seedSales() throws Exception {
        jdbc.execute("TRUNCATE login_throttle, staff, customer RESTART IDENTITY CASCADE");
        cashier = staffRepository.save(new Staff("Test Cashier", pinHasher.hash("123456"), StaffRole.STAFF, 1L)).getId();
        TestRegister.open(jdbc, cashier);
        sell(WINTER_SALE);
        sell(SUMMER_SALE);
        long refunded = sell(Instant.parse("2026-03-10T12:00:00Z"));
        jdbc.update("UPDATE sale_order SET refund_reason = 'Damaged', refunded_by = ?, refunded_at = ? WHERE id = ?",
                cashier, Timestamp.from(REFUND), refunded);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "Asia/Kuala_Lumpur", "Europe/London", "America/New_York", "CET",
            "+08:00", "-08:00", "+05:45", "-03:30", "Z", "UTC", "GMT+8", "UTC+08:00"})
    void salesAndRefundsFallOnTheBusinessZonesDateAndHour(String zoneName) {
        ZoneId zone = ZoneId.of(zoneName);
        var service = new SalesOverviewService(dashboard, namedJdbc, new OutletProperties(zone, "60"), Clock.systemUTC());

        for (Instant sale : new Instant[]{WINTER_SALE, SUMMER_SALE}) {
            ZonedDateTime local = sale.atZone(zone);
            var overview = service.overview(headOffice(), local.toLocalDate(), local.toLocalDate(), 1L);

            assertThat(overview.days()).singleElement().satisfies(day -> {
                assertThat(day.orders()).isEqualTo(1);
                assertThat(day.netSales()).isEqualByComparingTo("16.00");
            });
            assertThat(overview.hours()).filteredOn(hour -> hour.orders() > 0)
                    .extracting(SalesOverviewService.HourTotal::hour).containsExactly(local.getHour());
        }

        LocalDate refundDay = LocalDate.ofInstant(REFUND, zone);
        assertThat(service.overview(headOffice(), refundDay, refundDay, 1L).days()).singleElement()
                .satisfies(day -> assertThat(day.netSales()).isEqualByComparingTo("-16.00"));
    }

    private long sell(Instant closedAt) throws Exception {
        String body = mockMvc.perform(post("/api/v1/orders")
                        .with(jwt().jwt(token -> token.claim("outlet", 1L).subject(cashier.toString())))
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"clientRequestId":"%s","lines":[{"itemId":1,"quantity":1}],
                                 "payments":[{"paymentMethodId":2,"reference":"ref","amount":16.00}]}"""
                                .formatted(UUID.randomUUID())))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        long id = ((Number) JsonPath.read(body, "$.id")).longValue();
        jdbc.update("UPDATE sale_order SET created_at = ?, closed_at = ? WHERE id = ?",
                Timestamp.from(closedAt), Timestamp.from(closedAt), id);
        return id;
    }

    private static DashboardUser headOffice() {
        return DashboardUser.of(Jwt.withTokenValue("test").header("alg", "none").subject("admin-1")
                .claim("role", "ADMIN").claim("channel", "dashboard").build());
    }
}
