package io.github.hienpham0344.stayfinder.common.exception;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/** Logs server-side failures under a correlation id without exception messages (may carry PII/secrets). */
public final class ErrorDiagnosticLogger {
    private static final Logger log = LoggerFactory.getLogger(ErrorDiagnosticLogger.class);
    private static final Pattern SAFE_IDENTIFIER = Pattern.compile("[A-Za-z0-9_]{1,63}");
    private static final int MAX_FRAMES = 25;

    private ErrorDiagnosticLogger() {
    }

    /** Logs the failure and returns the diagnosticId to expose to the client. */
    public static String log(Throwable throwable) {
        String diagnosticId = UUID.randomUUID().toString();
        IntegrityViolationClassifier.Details db = IntegrityViolationClassifier.details(throwable);
        String sqlState = db == null || db.sqlState() == null || !SAFE_IDENTIFIER.matcher(db.sqlState()).matches()
                ? null : db.sqlState();
        String constraint = db == null || db.constraint() == null || !SAFE_IDENTIFIER.matcher(db.constraint()).matches()
                ? null : db.constraint();
        log.error("Unhandled backend error: diagnosticId={}, errorType={}, rootType={}, sqlState={}, constraint={}\n{}",
                diagnosticId, throwable.getClass().getName(), root(throwable).getClass().getName(),
                sqlState, constraint, sanitizedTrace(throwable));
        return diagnosticId;
    }

    static Throwable root(Throwable throwable) {
        Set<Throwable> seen = new HashSet<>();
        Throwable current = throwable;
        while (current.getCause() != null && seen.add(current)) current = current.getCause();
        return current;
    }

    static String sanitizedTrace(Throwable throwable) {
        StringBuilder trace = new StringBuilder();
        Set<Throwable> seen = new HashSet<>();
        for (Throwable current = throwable; current != null && seen.add(current); current = current.getCause()) {
            trace.append(trace.isEmpty() ? "" : "Caused by: ").append(current.getClass().getName()).append('\n');
            StackTraceElement[] frames = current.getStackTrace();
            for (int i = 0; i < Math.min(frames.length, MAX_FRAMES); i++) {
                trace.append("\tat ").append(frames[i]).append('\n');
            }
        }
        return trace.toString();
    }
}
