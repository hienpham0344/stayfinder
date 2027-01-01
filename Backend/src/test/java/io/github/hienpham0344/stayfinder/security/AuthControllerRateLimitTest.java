package io.github.hienpham0344.stayfinder.security;

import com.github.benmanes.caffeine.cache.Ticker;
import io.github.hienpham0344.stayfinder.common.exception.GlobalExceptionHandler;
import io.github.hienpham0344.stayfinder.user.service.UserService;
import io.github.hienpham0344.stayfinder.security.signup.SignupController;
import io.github.hienpham0344.stayfinder.security.signup.SignupService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Duration;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AuthControllerRateLimitTest {
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        Duration window = Duration.ofMinutes(15);
        AuthRateLimiter limiter = new AuthRateLimiter(50, 1, 2, window,
                new CaffeineRateLimiterStore(window, 100, Ticker.systemTicker()));
        AuthService authService = mock(AuthService.class);
        when(authService.login(any(), any())).thenThrow(
                new io.github.hienpham0344.stayfinder.common.exception.BusinessException(
                        io.github.hienpham0344.stayfinder.common.exception.ErrorCode.UNAUTHORIZED));
        AuthController controller = new AuthController(authService, limiter, mock(UserService.class));
        mvc = MockMvcBuilders.standaloneSetup(controller, new SignupController(mock(SignupService.class)))
                .setControllerAdvice(new GlobalExceptionHandler())
                .addMappedInterceptors(new String[]{"/api/auth/login"}, mockInterceptor(limiter, true))
                .addMappedInterceptors(new String[]{"/api/auth/register"}, mockInterceptor(limiter, false))
                .build();
    }

    private static org.springframework.web.servlet.HandlerInterceptor mockInterceptor(AuthRateLimiter l, boolean login) {
        return new org.springframework.web.servlet.HandlerInterceptor() {
            @Override
            public boolean preHandle(jakarta.servlet.http.HttpServletRequest r,
                                     jakarta.servlet.http.HttpServletResponse s, Object h) {
                if (login) l.checkLoginIp(r.getRemoteAddr()); else l.checkRegisterIp(r.getRemoteAddr());
                return true;
            }
        };
    }

    @Test
    void registerIpLimitRejectsBeforeBodyBindWith429AndRetryAfter() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(APPLICATION_JSON).content("{bad"))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/auth/register").contentType(APPLICATION_JSON).content("{bad"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(jsonPath("$.code").value("TOO_MANY_REQUESTS"));
    }

    @Test
    void loginPairLimitAppliesAfterValidationPerNetwork() throws Exception {
        String body = "{\"email\":\"a@example.com\",\"password\":\"whatever123\"}";
        for (int i = 0; i < 2; i++) {
            mvc.perform(post("/api/auth/login").contentType(APPLICATION_JSON).content(body))
                    .andExpect(status().isUnauthorized());
        }
        mvc.perform(post("/api/auth/login").contentType(APPLICATION_JSON).content(body))
                .andExpect(status().isTooManyRequests()).andExpect(header().exists("Retry-After"));
        mvc.perform(post("/api/auth/login").contentType(APPLICATION_JSON).content(body)
                        .with(r -> { r.setRemoteAddr("10.9.9.9"); return r; }))
                .andExpect(status().isUnauthorized());
    }
}
