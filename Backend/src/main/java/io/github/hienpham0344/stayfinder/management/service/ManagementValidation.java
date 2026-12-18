package io.github.hienpham0344.stayfinder.management.service;

import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.net.URI;
import java.util.List;

public final class ManagementValidation {
    private static volatile boolean allowLoopbackHttpImages = false;

    private ManagementValidation() { }

    public static void setAllowLoopbackHttpImages(boolean allow) {
        allowLoopbackHttpImages = allow;
    }

    public static boolean isAllowLoopbackHttpImages() {
        return allowLoopbackHttpImages;
    }

    @Component
    static class LoopbackImageValidationConfig {
        LoopbackImageValidationConfig(
                @Value("${stayfinder.validation.allow-loopback-http-images:${STAYFINDER_ALLOW_LOOPBACK_HTTP_IMAGES:false}}") boolean allow) {
            ManagementValidation.setAllowLoopbackHttpImages(allow);
        }
    }

    public static void version(Long expected, long actual) {
        if (expected == null) throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        if (expected != actual) throw new BusinessException(ErrorCode.CONCURRENT_UPDATE);
    }

    public static void money(BigDecimal amount) {
        if (amount == null || amount.signum() <= 0 || amount.stripTrailingZeros().scale() > 0
                || amount.compareTo(new BigDecimal("9999999999999999")) > 0) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
    }

    public static void imageUrls(List<String> urls) {
        imageUrls(urls, allowLoopbackHttpImages);
    }

    public static void imageUrls(List<String> urls, boolean allowLoopbackHttp) {
        if (urls == null || urls.size() > 20) throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        for (String url : urls) {
            try {
                URI uri = URI.create(url);
                String scheme = uri.getScheme();
                String host = uri.getHost();
                boolean https = "https".equalsIgnoreCase(scheme);
                boolean loopbackHttp = allowLoopbackHttp && "http".equalsIgnoreCase(scheme)
                        && ("127.0.0.1".equals(host) || "localhost".equalsIgnoreCase(host));
                if ((!https && !loopbackHttp) || host == null || uri.getUserInfo() != null
                        || url.length() > 2000) throw new IllegalArgumentException();
            } catch (IllegalArgumentException | NullPointerException exception) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR);
            }
        }
    }
}
