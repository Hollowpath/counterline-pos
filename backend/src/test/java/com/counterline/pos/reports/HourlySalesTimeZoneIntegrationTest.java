package com.counterline.pos.reports;

import com.counterline.pos.TestRegister;
import com.counterline.pos.TestcontainersConfiguration;
import com.counterline.pos.auth.PinHasher;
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
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Hourly Sales groups by the hour java.time gives in the business time zone, whatever kind of zone it is. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
@Sql("/catalog-fixture.sql")
class HourlySalesTimeZoneIntegrationTest {

    private static final Instant WINTER_SALE = Instant.parse("2026-01-15T23:30:00Z");
    private static final Instant SUMMER_SALE = Instant.parse("2026-07-15T23:30:00Z");
    private static final Instant REFUND = Instant.parse("2026-05-20T23:30:00Z");

    @Autowired
    MockMvc mockMvc;
    @Autowired
    JdbcTemplate jdbc;
    @Autowired
    ReportQueries queries;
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
    void salesAndRefundsFallInTheBusinessZonesHour(String zoneName) {
        ZoneId zone = ZoneId.of(zoneName);

        for (Instant sale : new Instant[]{WINTER_SALE, SUMMER_SALE}) {
            assertThat(hourly(sale, zone)).singleElement().satisfies(total -> {
                assertThat(total.hour()).isEqualTo(sale.atZone(zone).getHour());
                assertThat(total.sales()).isEqualByComparingTo("16.00");
            });
        }
        assertThat(hourly(REFUND, zone)).singleElement().satisfies(total -> {
            assertThat(total.hour()).isEqualTo(REFUND.atZone(zone).getHour());
            assertThat(total.refunds()).isEqualByComparingTo("16.00");
        });
    }

    /** The hourly totals of the minute around an instant. */
    private java.util.List<ReportDtos.HourTotal> hourly(Instant at, ZoneId zone) {
        return queries.hourly(1L, at, at.plus(1, ChronoUnit.MINUTES), zone);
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
}
