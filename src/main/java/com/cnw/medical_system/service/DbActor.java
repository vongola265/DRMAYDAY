package com.cnw.medical_system.service;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Báo cho trigger của DB chung biết ai đang thao tác.
 * Các hàm như fn_bac_si_hien_tai() đọc biến phiên mayday.ma_nguoi; giá trị chỉ sống trong transaction hiện tại.
 */
@Component
@RequiredArgsConstructor
public class DbActor {
    private final JdbcTemplate jdbc;

    @Transactional(propagation = Propagation.MANDATORY)
    public void act(long personId) {
        jdbc.queryForObject("SELECT set_config('mayday.ma_nguoi', ?, true)", String.class, Long.toString(personId));
    }
}
