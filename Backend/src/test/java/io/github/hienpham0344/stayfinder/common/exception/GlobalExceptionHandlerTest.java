package io.github.hienpham0344.stayfinder.common.exception;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

import jakarta.persistence.PersistenceException;
import org.postgresql.util.PSQLException;
import org.postgresql.util.ServerErrorMessage;
import org.springframework.data.core.PropertyReferenceException;
import org.springframework.data.core.TypeInformation;
import org.springframework.transaction.TransactionSystemException;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;

class GlobalExceptionHandlerTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();

    @Test
    void mapsBusinessExceptionsUsingTheirConfiguredPublicContract() {
        ResponseEntity<ErrorResponse> response = handler.handleBusinessException(
                new BusinessException(ErrorCode.ROOM_NOT_AVAILABLE));

        assertResponse(response, ErrorCode.ROOM_NOT_AVAILABLE);
    }

    @Test
    void mapsAuthenticationFailuresWithoutLeakingTheCredentialFailure() {
        ResponseEntity<ErrorResponse> response = handler.handleAuthenticationException(
                new BadCredentialsException("database password was rejected"));

        assertResponse(response, ErrorCode.UNAUTHORIZED);
        assertFalse(response.getBody().getMessage().contains("database password"));
    }

    @Test
    void mapsAuthorizationFailuresWithoutLeakingTheAuthorizationDetail() {
        ResponseEntity<ErrorResponse> response = handler.handleAccessDeniedException(
                new AccessDeniedException("requires ADMIN role"));

        assertResponse(response, ErrorCode.FORBIDDEN);
        assertFalse(response.getBody().getMessage().contains("ADMIN"));
    }

    private static PSQLException psql(String state, String constraint) {
        return new PSQLException(new ServerErrorMessage("SERROR\0C" + state + "\0Msecret value\0n" + constraint + "\0"));
    }

    @Test
    void mapsAllowlistedUniqueViolationToDuplicateResource() {
        ResponseEntity<ErrorResponse> response = handler.handleDataIntegrityViolationException(
                new DataIntegrityViolationException("x", psql("23505", "uq_users_email_normalized")));

        assertResponse(response, ErrorCode.DUPLICATE_RESOURCE);
        assertNull(response.getBody().getDiagnosticId());
    }

    @Test
    void mapsCommitWrappedForeignKeyAndExclusionViolations() {
        assertResponse(handler.handleDataIntegrityViolationException(new TransactionSystemException("commit",
                new PersistenceException(psql("23503", "reviews_booking_id_fkey")))), ErrorCode.RESOURCE_CONFLICT);
        assertResponse(handler.handleDataIntegrityViolationException(
                new PersistenceException(psql("23P01", "ex_booking_detail_room_stay_claim"))),
                ErrorCode.ROOM_NOT_AVAILABLE);
        assertResponse(handler.handleDataIntegrityViolationException(
                new DataIntegrityViolationException("x", psql("23514", "reviews_rating_check"))),
                ErrorCode.VALIDATION_ERROR);
    }

    @Test
    void unmappedOrNotNullIntegrityFailuresAreServerErrorsWithDiagnosticId() {
        for (Exception failure : new Exception[]{
                new DataIntegrityViolationException("unique constraint users_email_key"),
                new DataIntegrityViolationException("x", psql("23502", "anything")),
                new DataIntegrityViolationException("x", psql("23505", "uq_unknown")),
                new DataIntegrityViolationException("x", psql("23503", "unknown_fkey"))}) {
            ResponseEntity<ErrorResponse> response = handler.handleDataIntegrityViolationException(failure);
            assertResponse(response, ErrorCode.INTERNAL_SERVER_ERROR);
            assertNotNull(response.getBody().getDiagnosticId());
            assertFalse(response.getBody().getMessage().contains("secret"));
        }
    }

    @Test
    void mapsInvalidSortPropertyToValidationError() {
        assertResponse(handler.handleMalformedRequest(new PropertyReferenceException("nope",
                TypeInformation.of(String.class), java.util.List.of())), ErrorCode.VALIDATION_ERROR);
    }

    @Test
    void rateLimitEmitsRetryAfterHeader() {
        ResponseEntity<ErrorResponse> response = handler.handleRateLimit(
                new RateLimitExceededException(java.time.Duration.ofMillis(1500)));

        assertResponse(response, ErrorCode.TOO_MANY_REQUESTS);
        assertEquals("2", response.getHeaders().getFirst("Retry-After"));
    }

    @Test
    void mapsUnexpectedFailuresToTheStableInternalErrorContract() {
        ResponseEntity<ErrorResponse> response = handler.handleUnexpectedException(
                new IllegalStateException("connection string leaked"));

        assertResponse(response, ErrorCode.INTERNAL_SERVER_ERROR);
        assertFalse(response.getBody().getMessage().contains("connection string"));
    }

    private void assertResponse(ResponseEntity<ErrorResponse> response, ErrorCode errorCode) {
        assertEquals(errorCode.getStatus(), response.getStatusCode());
        assertEquals(errorCode.getCode(), response.getBody().getCode());
        assertEquals(errorCode.getMessage(), response.getBody().getMessage());
        assertEquals(errorCode.getStatus().value(), response.getBody().getStatus());
    }
}
