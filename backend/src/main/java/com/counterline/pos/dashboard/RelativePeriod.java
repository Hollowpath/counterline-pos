package com.counterline.pos.dashboard;

import com.counterline.pos.common.BadRequestException;

import java.time.LocalDate;
import java.util.Arrays;
import java.util.function.UnaryOperator;

/** The periods the Overview offers, each counted from a given "today". */
enum RelativePeriod {
    TODAY("today", today -> today, today -> today),
    YESTERDAY("yesterday", today -> today.minusDays(1), today -> today.minusDays(1)),
    LAST_7_DAYS("7d", today -> today.minusDays(6), today -> today),
    LAST_30_DAYS("30d", today -> today.minusDays(29), today -> today),
    THIS_MONTH("month", today -> today.withDayOfMonth(1), today -> today);

    private final String code;
    private final UnaryOperator<LocalDate> from;
    private final UnaryOperator<LocalDate> to;

    RelativePeriod(String code, UnaryOperator<LocalDate> from, UnaryOperator<LocalDate> to) {
        this.code = code;
        this.from = from;
        this.to = to;
    }

    static RelativePeriod of(String code) {
        return Arrays.stream(values()).filter(period -> period.code.equals(code)).findFirst()
                .orElseThrow(() -> new BadRequestException("Unknown period: " + code));
    }

    LocalDate from(LocalDate today) {
        return from.apply(today);
    }

    LocalDate to(LocalDate today) {
        return to.apply(today);
    }
}
