package com.cnw.medical_system.dto.request;

import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.annotation.JsonNaming;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
public class CreateWorkspacePatientRequest extends RegisterRequest {
    @PastOrPresent(message = "Ngày sinh không được ở tương lai")
    private LocalDate dateOfBirth;

    @Size(max = 100, message = "Tỉnh / thành phố tối đa 100 ký tự")
    private String cityAddress;
    @Size(max = 100, message = "Xã / phường tối đa 100 ký tự")
    private String communeAddress;
    @Size(max = 255, message = "Địa chỉ bệnh nhân tối đa 255 ký tự")
    private String hamletAddress;
    @Size(max = 50, message = "Mã HIS tối đa 50 ký tự")
    private String maHis;
    @Pattern(regexp = "Cong nhan|Nong dan|Hoc sinh - Sinh vien|Can bo cong chuc|Khac",
            message = "Nghề nghiệp không hợp lệ")
    private String career;
    @Size(max = 50, message = "Dân tộc tối đa 50 ký tự")
    private String ethnic;
    @Size(max = 30, message = "Số thẻ bảo hiểm y tế tối đa 30 ký tự")
    private String healthInsuranceNumber;
    private LocalDate healthInsuranceValidate;
    @Size(max = 250, message = "Họ tên người thân tối đa 250 ký tự")
    private String nextOfKinName;
    @Size(max = 255, message = "Địa chỉ người thân tối đa 255 ký tự")
    private String nextOfKinAddress;
    @Pattern(regexp = "[0-9]{10}", message = "Số điện thoại người thân phải gồm 10 chữ số")
    private String nextOfKinPhone;
}
