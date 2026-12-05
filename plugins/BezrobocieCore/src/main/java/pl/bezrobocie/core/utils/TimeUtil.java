package pl.bezrobocie.core.utils;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class TimeUtil {
    private static final Pattern PART = Pattern.compile("(\\d+)\\s*(mo|s|m|h|d|w|y)", Pattern.CASE_INSENSITIVE);

    private TimeUtil() {}

    /** Parses "30m", "1d12h", "2w" into millis; returns -1 when the string is not a duration. */
    public static long parse(String in) {
        if (in == null || in.isEmpty()) return -1;
        String s = in.toLowerCase().trim();
        Matcher m = PART.matcher(s);
        long total = 0;
        int end = 0;
        while (m.find()) {
            if (m.start() != end) return -1;
            long n = Long.parseLong(m.group(1));
            total += switch (m.group(2).toLowerCase()) {
                case "s" -> n * 1000L;
                case "m" -> n * 60_000L;
                case "h" -> n * 3_600_000L;
                case "d" -> n * 86_400_000L;
                case "w" -> n * 604_800_000L;
                case "mo" -> n * 2_592_000_000L;
                case "y" -> n * 31_536_000_000L;
                default -> 0;
            };
            end = m.end();
        }
        return end == s.length() && total > 0 ? total : -1;
    }

    public static String date(long millis) {
        return new SimpleDateFormat("dd.MM.yyyy HH:mm").format(new Date(millis));
    }

    public static String duration(long millis) {
        long s = Math.max(0, millis / 1000);
        long d = s / 86400, h = (s % 86400) / 3600, m = (s % 3600) / 60, sec = s % 60;
        StringBuilder b = new StringBuilder();
        if (d > 0) b.append(d).append("d ");
        if (h > 0) b.append(h).append("h ");
        if (m > 0) b.append(m).append("m ");
        if (b.isEmpty() || (d == 0 && h == 0)) b.append(sec).append("s");
        return b.toString().trim();
    }
}
