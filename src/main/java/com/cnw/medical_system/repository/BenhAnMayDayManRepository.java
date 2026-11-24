package com.cnw.medical_system.repository;

import com.cnw.medical_system.entity.BenhAnMayDayMan;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface BenhAnMayDayManRepository extends JpaRepository<BenhAnMayDayMan, Long> {
}
