package io.github.hienpham0344.stayfinder.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Applies per-network throttles before request bodies are bound. */
@Configuration
public class AuthRateLimitWebConfig implements WebMvcConfigurer {
    private final ObjectProvider<AuthRateLimiter> rateLimiterProvider;

    /** Provider keeps slice tests (@WebMvcTest) that do not scan the limiter bean working. */
    public AuthRateLimitWebConfig(ObjectProvider<AuthRateLimiter> rateLimiterProvider) {
        this.rateLimiterProvider = rateLimiterProvider;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        AuthRateLimiter rateLimiter = rateLimiterProvider.getIfAvailable();
        if (rateLimiter == null) return;
        registry.addInterceptor(new HandlerInterceptor() {
            @Override
            public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
                if ("POST".equals(request.getMethod())) rateLimiter.checkLoginIp(request.getRemoteAddr());
                return true;
            }
        }).addPathPatterns("/api/auth/login", "/api/auth/reset-password", "/api/auth/verify-email");
        registry.addInterceptor(new HandlerInterceptor() {
            @Override
            public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
                if ("POST".equals(request.getMethod())) rateLimiter.checkRegisterIp(request.getRemoteAddr());
                return true;
            }
        }).addPathPatterns("/api/auth/register", "/api/auth/forgot-password", "/api/auth/resend-verification", "/api/intake/**");
    }
}
