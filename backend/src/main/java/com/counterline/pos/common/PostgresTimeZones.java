package com.counterline.pos.common;

import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Map;

/**
 * A {@link ZoneId} as PostgreSQL's {@code AT TIME ZONE} must be given it, so that dates and hours
 * grouped in SQL are those java.time gives for the same zone. Its {@code getId()} is not always that.
 */
public final class PostgresTimeZones {

    /**
     * Region IDs PostgreSQL would take for a fixed-offset abbreviation, losing their summer time:
     * each is given as a full zone name with the same rules.
     */
    private static final Map<String, String> ABBREVIATION_LIKE = Map.of(
            "CET", "Europe/Brussels",
            "EET", "Europe/Athens",
            "MET", "Europe/Brussels",
            "WET", "Europe/Lisbon");

    private PostgresTimeZones() {
    }

    public static String name(ZoneId zone) {
        // Fixed offsets however written ("+08:00", "GMT+8", "Z", "Etc/GMT-8").
        if (zone.normalized() instanceof ZoneOffset offset) {
            int seconds = offset.getTotalSeconds();
            // PostgreSQL reads an offset the POSIX way, positive west of Greenwich: the sign is reversed.
            return seconds == 0 ? "UTC" : ZoneOffset.ofTotalSeconds(-seconds).getId();
        }
        return ABBREVIATION_LIKE.getOrDefault(zone.getId(), zone.getId());
    }
}
