package com.cnw.medical_system.service;

import com.cnw.medical_system.exception.ApiContractException;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
@Profile("!test")
@ConditionalOnProperty(name = "mayday.sms.twilio.enabled", havingValue = "true")
class TwilioOtpDelivery implements OtpDelivery {
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();
    private final URI endpoint;
    private final String authorization;
    private final String messagingService;

    TwilioOtpDelivery(@Value("${mayday.sms.twilio.account-sid}") String account,
            @Value("${mayday.sms.twilio.auth-token}") String token,
            @Value("${mayday.sms.twilio.messaging-service}") String messagingService) {
        if (!account.matches("AC[0-9a-fA-F]{32}") || token.isBlank() || !messagingService.matches("MG[0-9a-fA-F]{32}")) {
            throw new IllegalArgumentException("Cấu hình SMS không hợp lệ");
        }
        this.endpoint = URI.create("https://api.twilio.com/2010-04-01/Accounts/" + account + "/Messages.json");
        this.authorization = "Basic " + Base64.getEncoder()
                .encodeToString((account + ":" + token).getBytes(StandardCharsets.UTF_8));
        this.messagingService = messagingService;
    }

    @Override
    public void deliver(String phone, String code) {
        String sms = "DrMayDay: Ma khoi phuc mat khau la " + code + ". Ma co hieu luc 10 phut.";
        String form = "To=" + encode("+84" + phone.substring(1)) + "&MessagingServiceSid=" + messagingService
                + "&Body=" + encode(sms);
        var request = HttpRequest.newBuilder(endpoint).timeout(Duration.ofSeconds(8))
                .header("Authorization", authorization)
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(form)).build();
        try {
            int status = http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
            if (status != 201) throw unavailable();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw unavailable();
        } catch (IOException e) {
            throw unavailable();
        }
    }

    private String encode(String text) { return URLEncoder.encode(text, StandardCharsets.UTF_8); }

    private ApiContractException unavailable() {
        return new ApiContractException(HttpStatus.SERVICE_UNAVAILABLE, "9999", "Hiện chưa gửi được SMS khôi phục mật khẩu");
    }
}
