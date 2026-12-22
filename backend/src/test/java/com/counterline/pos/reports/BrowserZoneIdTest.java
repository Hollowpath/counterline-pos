package com.counterline.pos.reports;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.time.ZoneId;

import static org.assertj.core.api.Assertions.assertThat;

/** The timecards report's zone reaches {@code Intl.DateTimeFormat}, which takes fewer spellings than java.time. */
class BrowserZoneIdTest {

    @ParameterizedTest
    @CsvSource({
            "Asia/Kuala_Lumpur, Asia/Kuala_Lumpur",
            "Europe/London,     Europe/London",
            "CET,               CET",
            "+08:00,            +08:00",
            "-03:30,            -03:30",
            "GMT+8,             +08:00",
            "UTC+08:00,         +08:00",
            "Z,                 UTC",
            "UTC,               UTC",
            "GMT,               UTC",
    })
    void isWrittenAsTheBrowserReadsIt(String configured, String sent) {
        assertThat(ReportService.browserZoneId(ZoneId.of(configured))).isEqualTo(sent);
    }
}
