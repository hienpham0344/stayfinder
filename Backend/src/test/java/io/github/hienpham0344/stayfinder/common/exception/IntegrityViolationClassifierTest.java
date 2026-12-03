package io.github.hienpham0344.stayfinder.common.exception;

import org.junit.jupiter.api.Test;
import org.postgresql.util.PSQLException;
import org.postgresql.util.ServerErrorMessage;

import static org.junit.jupiter.api.Assertions.*;

class IntegrityViolationClassifierTest {
    private static PSQLException psql(String state, String constraint) {
        return new PSQLException(new ServerErrorMessage("SERROR\0C" + state + "\0Mmsg\0n" + constraint + "\0"));
    }

    @Test
    void classifiesBySqlStateAndAllowlist() {
        assertEquals(ErrorCode.DUPLICATE_RESOURCE,
                IntegrityViolationClassifier.classify(new RuntimeException(psql("23505", "uq_payments_transaction_id"))).orElseThrow());
        assertTrue(IntegrityViolationClassifier.classify(psql("23505", "other_key")).isEmpty());
        assertTrue(IntegrityViolationClassifier.classify(psql("23502", "uq_payments_transaction_id")).isEmpty());
        assertTrue(IntegrityViolationClassifier.classify(new RuntimeException("no db cause")).isEmpty());
    }

    @Test
    void diagnosticLoggerTraceOmitsExceptionMessages() {
        String trace = ErrorDiagnosticLogger.sanitizedTrace(new IllegalStateException("password=hunter2"));
        assertFalse(trace.contains("hunter2"));
        assertTrue(trace.startsWith("java.lang.IllegalStateException"));
    }
}
