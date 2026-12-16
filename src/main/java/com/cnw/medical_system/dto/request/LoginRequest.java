package com.cnw.medical_system.dto.request;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonSetter;
import jakarta.validation.constraints.NotBlank;
import lombok.*;
import lombok.experimental.FieldDefaults;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class LoginRequest {
    @NotBlank(message = "Tên đăng nhập không được để trống")
    @JsonAlias("username")
    String tenDangNhap;

    @JsonIgnore
    boolean phoneInput;

    @JsonSetter("phone")
    public void setPhone(String phone) {
        this.tenDangNhap = phone;
        this.phoneInput = true;
    }

    @NotBlank(message = "Mật khẩu không được để trống")
    @JsonAlias("password")
    String matKhau;
}
