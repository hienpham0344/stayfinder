package io.github.hienpham0344.stayfinder.common.exception;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.experimental.FieldDefaults;

@Getter
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class ErrorResponse {
    String code;
    String message;
    int status;
    @JsonInclude(JsonInclude.Include.NON_NULL)
    String diagnosticId;

    public ErrorResponse(String code, String message, int status) {
        this(code, message, status, null);
    }

    public ErrorResponse(String code, String message, int status, String diagnosticId) {
        this.code = code;
        this.message = message;
        this.status = status;
        this.diagnosticId = diagnosticId;
    }
}
