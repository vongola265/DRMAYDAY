package com.cnw.medical_system.service;

import com.cnw.medical_system.dto.request.LoginRequest;
import com.cnw.medical_system.dto.response.LoginResponse;
import com.cnw.medical_system.entity.TaiKhoan;
import com.cnw.medical_system.entity.VaiTro;
import com.cnw.medical_system.repository.NguoiRepository;
import com.cnw.medical_system.repository.TaiKhoanRepository;
import com.cnw.medical_system.repository.VaiTroRepository;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import jakarta.servlet.http.HttpServletRequest;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;

import org.springframework.context.annotation.Import;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import javax.management.RuntimeErrorException;

import java.util.Date;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.core.env.Environment;
import com.cnw.medical_system.exception.ApiContractException;
import com.cnw.medical_system.exception.ResourceNotFoundException;
import org.springframework.transaction.annotation.Transactional;
import com.cnw.medical_system.dto.request.RegisterRequest;
import com.cnw.medical_system.dto.request.ResetPasswordRequest;
import com.cnw.medical_system.entity.VaiTro;
import com.cnw.medical_system.entity.Nguoi;
import com.cnw.medical_system.entity.BenhNhan;
import com.cnw.medical_system.repository.BenhNhanRepository;
import com.cnw.medical_system.dto.response.UserAdminResponse;
import com.cnw.medical_system.dto.response.UserResponse;
import com.cnw.medical_system.mapper.UserMapper;
import org.springframework.security.core.context.SecurityContextHolder;
import com.cnw.medical_system.dto.request.ChangePasswordRequest;
import com.cnw.medical_system.dto.request.CreateStaffRequest;
import com.cnw.medical_system.dto.request.ForgotPasswordRequest;
import com.cnw.medical_system.service.TokenBlacklistService;
import com.cnw.medical_system.service.OtpService;

@Service
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class AuthenticationService {
    TaiKhoanRepository taiKhoanRepository;
    NguoiRepository nguoiRepository;
    BenhNhanRepository benhNhanRepository;
    VaiTroRepository vaiTroRepository;
    TokenBlacklistService tokenBlacklistService;
    OtpService otpService;
    Environment environment;
    JwtCredentials jwtCredentials;
    StaffOrganizationService staffOrganization;
    UserMapper userMapper;
    // Khóa bí mật để ký token ( chuỗi phải dài tối thiểu 32 ký tự để đảm bảo chuẩn
    // SHA-256)
    PasswordEncoder passwordEncoder = new BCryptPasswordEncoder();
    ConcurrentHashMap<String, Integer> failedLoginAttempts = new ConcurrentHashMap<>();

    // Quên mật khẩu: kiểm tra số điện thoại và cấp mã OTP
    @Transactional
    public String forgotPassword(ForgotPasswordRequest request) {
        // tìm tài khoản theo số điện thoại
        TaiKhoan taiKhoan = taiKhoanRepository.findByNguoi_SoDienThoai(request.getSoDienThoai())
                .orElseThrow(() -> new RuntimeException("Số điện thoại chưa được đăng ký trên hệ thống"));
        if (!Boolean.TRUE.equals(taiKhoan.getTrangThaiHoatDong())) {
            throw new RuntimeException("Tài khoản của bạn hiện đang bị khóa ");
        }
        otpService.send(request.getSoDienThoai());
        return "Đã gửi hướng dẫn khôi phục";
    }

    // Đặt lại mật khẩu mới khi có mã OTP
    @Transactional
    public String resetPassWord(ResetPasswordRequest request) {
        TaiKhoan taiKhoan = taiKhoanRepository.findByNguoi_SoDienThoai(request.getSoDienThoai())
                .orElseThrow(() -> new RuntimeException("Số điện thoại chưa được đăng ký trên hệ thống"));
        if (!Boolean.TRUE.equals(taiKhoan.getTrangThaiHoatDong())) {
            throw new ApiContractException(HttpStatus.FORBIDDEN, "1009", "Tài khoản hiện đang bị khóa");
        }
        if (request.getMatKhauMoi().getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
            throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Mật khẩu mới quá dài");
        }
        // xác thực OTP
        boolean isValid = otpService.validateOtp(request.getSoDienThoai(), request.getMaOtp());
        if (!isValid)
            throw new ApiContractException(HttpStatus.BAD_REQUEST, "9993", "Mã OTP không chính xác hoặc đã hết hạn");
        // mã hóa BCrypt mật khẩu mới và lưu lại
        taiKhoan.setMatKhauMaHoa(passwordEncoder.encode(request.getMatKhauMoi()));
        taiKhoanRepository.save(taiKhoan);
        failedLoginAttempts.remove(request.getSoDienThoai());
        failedLoginAttempts.remove(taiKhoan.getTenDangNhap());
        return "Đặt lại mật khẩu thành công ";
    }

    // Phương thức logout
    public String logout(HttpServletRequest request) {
        // rút trực tiếp từ mẩu giấy đã dán từ filter ra
        Claims claims = (Claims) request.getAttribute("jwt_claims");
        String token = (String) request.getAttribute("jwt_token");
        if (claims == null || token == null) {
            throw new RuntimeException("Không tìm thấy thông tin phiên đăng nhập để đăng xuất");
        }
        // Lấy ngày hết hạn đã được giải mã sẵn từ trước
        Date expiryTime = claims.getExpiration();
        tokenBlacklistService.blacklistToken(token, expiryTime);
        return "Đăng xuất thành công!";
    }

    @Transactional
    public UserAdminResponse createStaff(CreateStaffRequest request) {
        // 1.Lấy thông tin người đang thực hiện gọi API từ Token
        var context = SecurityContextHolder.getContext();
        String currentUsername = context.getAuthentication().getName();
        TaiKhoan currentAccount = taiKhoanRepository.findByTenDangNhap(currentUsername)
                .orElseThrow(() -> new RuntimeException("Tài khoản không tồn tại "));
        // 2.Bảo vệ phân quyền: chỉ có vai trò 'admin' mới được phép tạo nhan viên
        if (currentAccount.getVaiTro() == null
                || !"admin".equalsIgnoreCase(currentAccount.getVaiTro().getTenVaiTro())) {
            throw new RuntimeException("Bạn không có quyền thực hiện hành động này. Chỉ Admin mới được tạo nhân viên!");
        }
        // Tên đăng nhập nếu không truyền thì mặc định lấy số điện thoại
        String username = (request.getTenDangNhap() != null && !request.getTenDangNhap().isBlank())
                ? request.getTenDangNhap()
                : request.getSoDienThoai();

        // 3. Kiểm tra trùng tên đăng nhập và số điện thoại
        if (taiKhoanRepository.existsByTenDangNhap(username)) {
            throw new RuntimeException("Tên đăng nhập đã tồn tại trên hệ thống");
        }
        if (nguoiRepository.existsBySoDienThoai(request.getSoDienThoai())) {
            throw new RuntimeException("Số điện thoại này đã được sử dụng");
        }
        VaiTro vaiTro = vaiTroRepository.findById(request.getMaVaiTro())
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy vai trò"));
        var staffRoles = java.util.Set.of("bac_si", "doctor", "dieu_duong", "nurse", "ky_thuat_vien", "technician");
        if (!staffRoles.contains(vaiTro.getTenVaiTro().toLowerCase(java.util.Locale.ROOT))) {
            throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Vai trò không dành cho nhân viên y tế");
        }
        staffOrganization.validate(request.getMaChiNhanh(), request.getMaKhoa(), request.getMaPhong());
        if (request.getHoTen().matches("(?is).*<\\s*/?\\s*(script|iframe|img|svg|object|embed).*")) {
            throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Họ và tên chứa ký tự không hợp lệ");
        }
        String gender = request.getGioiTinh() == null ? null : ("male".equals(request.getGioiTinh()) ? "Nam" : "Nu");
        Nguoi nguoi = Nguoi.builder().hoTen(request.getHoTen().trim()).soDienThoai(request.getSoDienThoai())
                .gioiTinh(gender).build();
        nguoi = nguoiRepository.save(nguoi);

        // 6. Lưu tài khoản vào bảng 'taikhoan' với mật khẩu đã mã hóa BCrypt
        TaiKhoan taiKhoan = TaiKhoan.builder().nguoi(nguoi).vaiTro(vaiTro).tenDangNhap(username)
                .matKhauMaHoa(passwordEncoder.encode(request.getMatKhau())).trangThaiHoatDong(true).build();

        taiKhoan = taiKhoanRepository.save(taiKhoan);
        staffOrganization.assign(taiKhoan.getMaTaiKhoan(), request.getMaChiNhanh(), request.getMaKhoa(), request.getMaPhong());
        return staffOrganization.hydrate(userMapper.toUserAdminResponse(taiKhoan));
    }

    @Transactional
    public String changePassword(ChangePasswordRequest request, HttpServletRequest httpRequest) {
        // Kiểm tra xác nhận mật khẩu mới và mật khẩu xác nhận giống nhau không
        if (!request.getMatKhauMoi().equals(request.getMatKhauXacNhan()))
            throw new RuntimeException("Mật khẩu xác nhận không khớp với mật khẩu mới");

        // 1. Tự động lấy tên tài khoản từ Token(SecurityContext)
        var context = SecurityContextHolder.getContext();
        String username = context.getAuthentication().getName();
        // 2. Tìm tài khoản trong database
        TaiKhoan taiKhoan = taiKhoanRepository.findByTenDangNhap(username)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy thông tin tài khoản"));
        // 3. Kiểm tra mật khẩu cũ người dùng có khớp với csdl không
        if (!passwordEncoder.matches(request.getMatKhauCu(), taiKhoan.getMatKhauMaHoa())) {
            throw new RuntimeException("Mật khẩu cũ không chính xác");

        }
        // 4. Kiểm tra mật khẩu mới không được trùng mật khẩu cũ
        if (passwordEncoder.matches(request.getMatKhauMoi(), taiKhoan.getMatKhauMaHoa())) {
            throw new RuntimeException("Mật khẩu mới không được trùng với mật khẩu cũ ");
        }
        // 5. Mã hóa BCrypt mật khẩu mới và lưu lại
        taiKhoan.setMatKhauMaHoa(passwordEncoder.encode(request.getMatKhauMoi()));
        taiKhoanRepository.save(taiKhoan);

        // Vô hiệu hóa token cũ
        Claims claims = (Claims) httpRequest.getAttribute("jwt_claims");
        String token = (String) httpRequest.getAttribute("jwt_token");
        if (claims != null && token != null)
            tokenBlacklistService.blacklistToken(token, claims.getExpiration());
        return "Đổi mật khẩu thành công!";

    }

    @Transactional(readOnly = true)
    public UserResponse getMyInfo() {
        // lấy tên đăng nhập từ SecurityContexxt ( do JwtAuthenticationFilter giải mã và
        // lưu vào)
        var context = SecurityContextHolder.getContext();
        String username = context.getAuthentication().getName();
        // Tìm tài khoản trong database
        TaiKhoan taiKhoan = taiKhoanRepository.findByTenDangNhap(username)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy thông tin tài khoản"));
        return UserResponse.builder().maTaiKhoan(taiKhoan.getMaTaiKhoan()).tenDangNhap(taiKhoan.getTenDangNhap())
                .hoTen(taiKhoan.getNguoi() != null ? taiKhoan.getNguoi().getHoTen() : null)
                .soDienThoai(taiKhoan.getNguoi() != null ? taiKhoan.getNguoi().getSoDienThoai() : null)
                .vaiTro(taiKhoan.getVaiTro() != null ? taiKhoan.getVaiTro().getTenVaiTro() : null)
                .trangThaiHoatDong(taiKhoan.getTrangThaiHoatDong()).build();
    }

    @Transactional(readOnly = true)
    public LoginResponse authenticate(LoginRequest request) {
        String loginId = request.getTenDangNhap();
        boolean legacyDemoPhone = request.isPhoneInput() && loginId.matches("^000[0-9]{7}$")
                && environment.getProperty("mayday.demo.legacy-phone-login", Boolean.class, false);
        if (!legacyDemoPhone && (request.isPhoneInput() ? !loginId.matches("^0[35789][0-9]{8}$")
                : !loginId.matches("^[a-zA-Z0-9_]{3,50}$"))) {
            throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Số điện thoại hoặc tên đăng nhập không hợp lệ");
        }
        int attempts = failedLoginAttempts.getOrDefault(loginId, 0);
        if (attempts >= 5) {
            throw new ApiContractException(HttpStatus.FORBIDDEN, "1009",
                    "Tài khoản tạm thời bị khóa do nhập sai mật khẩu quá nhiều lần");
        }

        // 1. tìm tài khoản theo tên đăng nhập hoặc số điện thoại
        TaiKhoan taiKhoan = taiKhoanRepository.findByTenDangNhap(loginId)
                .or(() -> taiKhoanRepository.findByNguoi_SoDienThoai(loginId))
                .orElseThrow(() -> new RuntimeException("Không tìm thấy tài khoản trên hệ thống"));
        // 2. kiểm tra mật khẩu (so khớp mật khẩu thô và mật khẩu mã hóa Bcrypt)
        boolean matches = passwordEncoder.matches(request.getMatKhau(), taiKhoan.getMatKhauMaHoa());
        if (!matches) {
            failedLoginAttempts.put(loginId, attempts + 1);
            if (attempts + 1 >= 5) {
                throw new ApiContractException(HttpStatus.FORBIDDEN, "1009",
                        "Tài khoản tạm thời bị khóa do nhập sai mật khẩu quá nhiều lần");
            }
            throw new RuntimeException("Tên đăng nhập hoặc mật khẩu không chính xác");
        }
        // 3.Kiểm tra tài khoản có bị vô hiệu háo không
        if (!Boolean.TRUE.equals(taiKhoan.getTrangThaiHoatDong())) {
            throw new RuntimeException("Tài khoản của bạn hiện đang bị khóa");
        }
        failedLoginAttempts.remove(loginId);
        // 4.Sinh JWT token
        String token = generateToken(taiKhoan);
        // 5. trả về kết quả
        return LoginResponse.builder()
                .token(token)
                .authenticated(true)
                .tenDangNhap(taiKhoan.getTenDangNhap())
                .vaiTro(taiKhoan.getVaiTro() != null ? taiKhoan.getVaiTro().getTenVaiTro() : null)
                .userInfo(userMapper.toUserAdminResponse(taiKhoan))
                .build();
    }

    @Transactional
    public UserAdminResponse signup(RegisterRequest request) {
        return userMapper.toUserAdminResponse(registerPatient(request));
    }

    TaiKhoan registerPatient(RegisterRequest request) {
        if (request.getHoTen() != null && request.getHoTen().matches("(?i).*<\\s*/?\\s*(script|iframe|img|svg|object|embed).*")) {
            throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Họ và tên chứa ký tự không hợp lệ");
        }
        String username = (request.getTenDangNhap() != null && !request.getTenDangNhap().isBlank())
                ? request.getTenDangNhap().trim()
                : request.getSoDienThoai().trim();

        // 1.Kiểm tra xem tên đăng nhập đã tồn tại chưa
        if (taiKhoanRepository.existsByTenDangNhap(username)) {
            throw new RuntimeException("Tên đăng nhập đã tồn tại trên hệ thống");
        }
        // 2.Kiểm tra xem số điện thoại đã được đăng ký chưa
        if (nguoiRepository.existsBySoDienThoai(request.getSoDienThoai())) {
            throw new RuntimeException("Số điện thoại này đã được sử dụng");
        }
        // 3. Lấy vai trò mặc định cho người đăng ký mới (vai trò 'benh_nhan' đã có sẵn trong DB)
        VaiTro vaitTroMacDinh = vaiTroRepository.findByTenVaiTro("benh_nhan")
                .or(() -> vaiTroRepository.findByTenVaiTro("patient"))
                .orElseThrow(() -> new RuntimeException("Không tìm thấy vai trò mặc định trong hệ thống"));

        String normalizedGender = null;
        if (request.getGioiTinh() != null) {
            if ("male".equals(request.getGioiTinh())) {
                normalizedGender = "Nam";
            } else if ("female".equals(request.getGioiTinh())) {
                normalizedGender = "Nu";
            } else if ("other".equals(request.getGioiTinh())) {
                normalizedGender = "Kh";
            } else {
                throw new ApiContractException(HttpStatus.BAD_REQUEST, "1004", "Giới tính không hợp lệ");
            }
        }

        // 4. Tạo và lưu thông tin cá nhân vào bảng 'nguoi'
        Nguoi nguoi = Nguoi.builder()
                .hoTen(request.getHoTen().trim())
                .soDienThoai(request.getSoDienThoai().trim())
                .gioiTinh(normalizedGender)
                .build();
        nguoi = nguoiRepository.save(nguoi);
        benhNhanRepository.save(BenhNhan.builder().nguoi(nguoi).build());

        // 5.Tạo và lưu tài khoản vào bảng 'taikhoan' với mật khẩu đã mã hóa BCrypt
        TaiKhoan taiKhoan = TaiKhoan.builder().nguoi(nguoi).vaiTro(vaitTroMacDinh).tenDangNhap(username)
                .matKhauMaHoa(passwordEncoder.encode(request.getMatKhau())).trangThaiHoatDong(true).build();
        return taiKhoanRepository.save(taiKhoan);
    }

    private String generateToken(TaiKhoan taiKhoan) {
        return Jwts.builder()
                .id(UUID.randomUUID().toString())
                .subject(taiKhoan.getTenDangNhap())
                .claim("userId", taiKhoan.getMaTaiKhoan())
                .claim("ver", jwtCredentials.version(taiKhoan))
                .claim("role", taiKhoan.getVaiTro() != null ? taiKhoan.getVaiTro().getTenVaiTro() : "")
                .issuedAt(new Date())
                .expiration(new Date(System.currentTimeMillis() + 1000 * 60 * 60 * 24))
                .signWith(jwtCredentials.signingKey()).compact();
    }
}
