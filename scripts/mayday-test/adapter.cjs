// Adapter của bộ API test lớp cho DrMayDay trên schema DB chung.
// Chỉ chạy với DB kiểm thử dựng mới trên loopback (run.sh tạo và xóa); không bao giờ trỏ vào DB chung.
const { createHmac, randomInt, randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const database = process.env.MAYDAY_TEST_DB_NAME;
const pgHost = '127.0.0.1';
const pgPort = process.env.MAYDAY_TEST_PG_PORT || '5432';
const fixtureCleanup = new Map();
const staffFixtures = [];
const FIXTURE_DOCTOR = "(SELECT ma_nguoi FROM nguoi WHERE so_dien_thoai='0399999999')";
const FIXTURE_BRANCH = '(SELECT min(ma_chi_nhanh) FROM chinhanh)';
const AS_FIXTURE_DOCTOR = `SELECT set_config('mayday.ma_nguoi', ${FIXTURE_DOCTOR}::text, true) \\g /dev/null`;

function checkTarget(expectedDatabaseName) {
    const url = new URL(process.env.MAYDAY_TEST_BASE_URL);
    if (database !== expectedDatabaseName || !/^drmayday_test_[0-9]+$/.test(database) ||
        url.protocol !== 'http:' || url.hostname !== pgHost || !/^\d+$/.test(pgPort)) {
        throw new Error('The adapter requires the dedicated loopback DrMayDay test target.');
    }
}

function query(expectedDatabaseName, statement, values = {}) {
    checkTarget(expectedDatabaseName);
    const variables = Object.entries(values).map(([key, value]) => '--set=' + key + '=' + String(value ?? ''));
    const result = spawnSync('psql', [
        '-XAtq', '--host=' + pgHost, '--port=' + pgPort, '--dbname=' + database,
        '--set=ON_ERROR_STOP=1', ...variables,
    ], { input: statement, encoding: 'utf8', timeout: 7000, env: { ...process.env, PGCONNECT_TIMEOUT: '3' } });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(result.stderr.trim());
    return result.stdout.trim();
}

const lastLine = output => output.split('\n').filter(Boolean).at(-1) ?? '';
const lines = output => output.split('\n').filter(Boolean);

// Dọn fixture trên DB kiểm thử dùng một lần: tắt trigger và khóa ngoại trong giao dịch để xóa thẳng.
function purge(db, statement, values) {
    query(db, 'BEGIN;\nSET LOCAL session_replication_role = replica;\n' + statement + '\nCOMMIT;', values);
}

function trackFixture(cleanup) {
    const id = randomUUID();
    fixtureCleanup.set(id, cleanup);
    return id;
}

function cleanupTracked(ids = []) {
    for (const id of ids) {
        if (!fixtureCleanup.has(id)) continue;
        fixtureCleanup.get(id)();
        fixtureCleanup.delete(id);
    }
    return { cleaned: true };
}

function recordCleanup(db, id) {
    purge(db, `
        DELETE FROM anhchuptonthuong WHERE ma_tep_dinh_kem IN (SELECT ma_tep_dinh_kem FROM tepdinhkem WHERE ma_ho_so=:'id');
        DELETE FROM tepdinhkem WHERE ma_ho_so=:'id';
        DELETE FROM phieutraloi WHERE ma_ho_so=:'id';
        DELETE FROM phienkham WHERE ma_ho_so=:'id';
        DELETE FROM hosobenhan WHERE ma_ho_so=:'id';
    `, { id });
}

function ensureStaff(db, personId) {
    if (!personId) return;
    query(db, `INSERT INTO nhanvien (ma_nhan_vien, ma_chi_nhanh) VALUES (:'personId', ${FIXTURE_BRANCH})
               ON CONFLICT (ma_nhan_vien) DO NOTHING;`, { personId });
}

function createOrganizationFixture(db) {
    const fixture = JSON.parse(query(db, `
        WITH branch AS (
            INSERT INTO chinhanh (ten_chi_nhanh, dia_chi) VALUES (:'name', 'Local API fixture') RETURNING ma_chi_nhanh
        ), dept AS (
            INSERT INTO khoaphong (ten_khoa_phong, loai_khoa, ma_chi_nhanh)
            SELECT 'Test Department', 'Lâm sàng', ma_chi_nhanh FROM branch RETURNING ma_khoa_phong, ma_chi_nhanh
        ), room AS (
            INSERT INTO phongkham (ten_phong_kham, ma_chi_nhanh, ma_khoa_phong)
            SELECT 'Test Room', ma_chi_nhanh, ma_khoa_phong FROM dept RETURNING ma_phong_kham
        )
        SELECT json_build_object('branch_id', dept.ma_chi_nhanh, 'department_id', dept.ma_khoa_phong,
                                 'room_id', room.ma_phong_kham) FROM dept, room;
    `, { name: 'API Fixture ' + randomUUID() }));
    staffFixtures.push(fixture);
    return fixture;
}

function deleteOrganization(db, fixture) {
    purge(db, `
        DELETE FROM phongkham WHERE ma_phong_kham=:'room_id';
        DELETE FROM khoaphong WHERE ma_khoa_phong=:'department_id';
        DELETE FROM chinhanh WHERE ma_chi_nhanh=:'branch_id';
    `, fixture);
}

function prepareStaffFixture({ expectedDatabaseName: db }) {
    const main = createOrganizationFixture(db);
    const other = createOrganizationFixture(db);
    const deleted = createOrganizationFixture(db);
    deleteOrganization(db, deleted);
    return { ...main, other_branch_department_id: other.department_id, other_department_room_id: other.room_id,
        deleted_branch_id: deleted.branch_id, deleted_department_id: deleted.department_id };
}

// Mẫu bệnh án công khai do bác sĩ fixture tạo và phát hành (trigger DB đòi tác giả là bác sĩ hiện tại).
function createTemplate(db, uniquePrefix, publish = true) {
    const code = ('FX_' + uniquePrefix.replace(/[^A-Za-z0-9]/g, '').toUpperCase()).slice(0, 40) + '_' + randomInt(1e6);
    const name = 'API fixture ' + uniquePrefix.slice(0, 45);
    const created = JSON.parse(lastLine(query(db, `
        BEGIN;
        ${AS_FIXTURE_DOCTOR}
        WITH template AS (
            INSERT INTO maubieu (ma_code, loai_mau, ten_mau, ma_nguoi_tao, pham_vi_chia_se)
            VALUES (:'code', 'BENH_AN', :'name', ${FIXTURE_DOCTOR}, 'CONG_KHAI') RETURNING ma_mau
        ), part AS (
            INSERT INTO phanmau (ma_mau, tieu_de, thu_tu) SELECT ma_mau, 'Fixture', 1 FROM template RETURNING ma_phan, ma_mau
        ), questions AS (
            INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu)
            SELECT part.ma_mau, part.ma_phan, def.code, def.text, def.kind, false, def.ord FROM part,
              (VALUES ('Q_CHOICE','Lựa chọn','CHON_MOT',1), ('Q_TEXT','Văn bản','CHU',2),
                      ('Q_MULTI','Nhiều lựa chọn','CHON_NHIEU',3), ('Q_OTHER','Lựa chọn khác','CHON_MOT',4)) def(code,text,kind,ord)
            RETURNING ma_cau_hoi, ma_code, loai_cau_hoi
        ), options AS (
            INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu)
            SELECT ma_cau_hoi, loai_cau_hoi, 'A', 'Đáp án A', 1 FROM questions WHERE loai_cau_hoi <> 'CHU'
            RETURNING ma_lua_chon, ma_cau_hoi
        )
        SELECT json_build_object('id', (SELECT ma_mau FROM template), 'questions',
            (SELECT json_object_agg(q.ma_code, json_build_object('question_id', q.ma_cau_hoi::text,
                                                                 'question_option_id', o.ma_lua_chon))
             FROM questions q LEFT JOIN options o ON o.ma_cau_hoi=q.ma_cau_hoi));
        COMMIT;
    `, { code, name })));
    if (publish) {
        query(db, `BEGIN;\n${AS_FIXTURE_DOCTOR}\nSELECT fn_phat_hanh_mau(:'id') \\g /dev/null\nCOMMIT;`, { id: created.id });
    }
    const fixtureId = trackFixture(() => purge(db, `
        DELETE FROM luachon WHERE ma_cau_hoi IN (SELECT ma_cau_hoi FROM cauhoi WHERE ma_mau=:'id');
        DELETE FROM cauhoi WHERE ma_mau=:'id';
        DELETE FROM phanmau WHERE ma_mau=:'id';
        DELETE FROM maubieu WHERE ma_mau=:'id';
    `, { id: created.id }));
    const q = created.questions;
    return { fixtureId, id: String(created.id), code, name, questions: {
        choice: q.Q_CHOICE, text: { question_id: q.Q_TEXT.question_id, question_option_id: null },
        json: q.Q_MULTI, foreignOption: q.Q_OTHER } };
}

function prepareWeek7Fixtures({ expectedDatabaseName: db, uniquePrefix }) {
    const template = createTemplate(db, uniquePrefix);
    const absentQuestionId = query(db, 'SELECT COALESCE(max(ma_cau_hoi), 0) + 100000 FROM cauhoi;');
    // Tuần 8, 9 cần hồ sơ mề đay mạn (tổn thương, UAS7 chỉ có ở hồ sơ MAN), còn hồ sơ theo mẫu là TUY_CHINH.
    const id = /^W[89]/.test(uniquePrefix) ? 'MAN' : template.code;
    return { fixtureIds: [template.fixtureId], template: { id, code: template.code, name: template.name },
        questions: template.questions, absentQuestionId };
}

// Bộ test dùng user_id (mã tài khoản) trả về lúc đăng ký; bảng nghiệp vụ dùng mã người.
function personOf(db, accountId) {
    if (accountId === undefined || accountId === null || accountId === '') return '';
    return query(db, "SELECT ma_nguoi FROM taikhoan WHERE ma_tai_khoan=:'id';", { id: accountId });
}

function prepareRecord({ expectedDatabaseName: db, patientId: patientAccount, assignedDoctorId: doctorAccount, templateId, status }) {
    const patientId = personOf(db, patientAccount);
    const assignedDoctorId = personOf(db, doctorAccount);
    ensureStaff(db, assignedDoctorId);
    query(db, "INSERT INTO benhnhan (ma_benh_nhan) VALUES (:'patientId') ON CONFLICT (ma_benh_nhan) DO NOTHING;", { patientId });
    const medicalRecordId = Number(lastLine(query(db, `
        BEGIN;
        SELECT set_config('mayday.ma_nguoi', COALESCE(NULLIF(:'doctor',''), ${FIXTURE_DOCTOR}::text), true) \\g /dev/null
        WITH template AS (
            SELECT ma_mau FROM maubieu WHERE loai_mau='BENH_AN' AND trang_thai='DANG_DUNG'
              AND (ma_code=:'template' OR ma_mau::text=:'template') ORDER BY phien_ban DESC LIMIT 1
        ), record AS (
            INSERT INTO hosobenhan (ma_benh_nhan, loai_benh_an, trang_thai, ma_mau_ban_dau)
            SELECT :'patient', CASE WHEN EXISTS (SELECT 1 FROM template) THEN 'TUY_CHINH' ELSE 'MAN' END,
                   :'status', (SELECT ma_mau FROM template)
            RETURNING ma_ho_so, loai_benh_an, ma_mau_ban_dau
        ), man AS (
            INSERT INTO benhanmaydayman (ma_ho_so) SELECT ma_ho_so FROM record WHERE loai_benh_an='MAN'
        ), visit AS (
            INSERT INTO phienkham (ma_ho_so, ma_bac_si, loai_benh_an, ngay_kham, lan_kham_thu, ma_mau)
            SELECT ma_ho_so, NULLIF(:'doctor','')::bigint, loai_benh_an, CURRENT_DATE, 1, ma_mau_ban_dau
            FROM record WHERE NULLIF(:'doctor','') IS NOT NULL RETURNING ma_phien_kham, loai_benh_an
        ), visit_man AS (
            INSERT INTO phienkhamman (ma_phien_kham) SELECT ma_phien_kham FROM visit WHERE loai_benh_an='MAN'
        )
        SELECT ma_ho_so FROM record;
        COMMIT;
    `, { patient: patientId, doctor: assignedDoctorId ?? '', template: templateId ?? '', status: status ?? 'pending' })));
    const fixtureId = trackFixture(() => recordCleanup(db, medicalRecordId));
    return { fixtureId, medicalRecordId, record: { medical_record_id: medicalRecordId, status } };
}

function screeningQuestions(db) {
    return JSON.parse(query(db, `
        SELECT json_agg(json_build_object('question_id', q.ma_code, 'question_text', q.noi_dung, 'type_question', q.loai_cau_hoi,
               'options', (SELECT json_agg(json_build_object('id', l.ma_lua_chon, 'value', l.ma_code, 'option_value', l.ma_code,
                                                             'option_text', l.noi_dung) ORDER BY l.thu_tu)
                           FROM luachon l WHERE l.ma_cau_hoi=q.ma_cau_hoi)) ORDER BY p.thu_tu, q.thu_tu)
        FROM maubieu m JOIN phanmau p ON p.ma_mau=m.ma_mau JOIN cauhoi q ON q.ma_phan=p.ma_phan
        WHERE m.loai_mau='PHAN_LOAI' AND m.trang_thai='DANG_DUNG';
    `));
}

function prepareWeek6Fixtures(args) {
    const db = args.expectedDatabaseName;
    const fixture = prepareWeek7Fixtures(args);
    const inactive = createTemplate(db, args.uniquePrefix + '_inactive', false);
    const unrelated = prepareWeek7Fixtures({ ...args, uniquePrefix: args.uniquePrefix + '_unrelated' });
    const ids = screeningQuestions(db);
    const validAnswers = ids.slice(0, 3).map(question => ({ question_id: question.question_id, option_value: question.options[0].value }));
    const noMatchAnswers = validAnswers.map(answer => ({ ...answer }));
    validAnswers[0].option_value = ids[0].options[1].value;
    const { choice, text, json, foreignOption } = fixture.questions;
    return { ...fixture, fixtureIds: [...fixture.fixtureIds, inactive.fixtureId, ...unrelated.fixtureIds],
        inactiveTemplateId: inactive.code, screeningQuestions: ids,
        recordQuestions: [text, choice, json],
        recordAnswers: [{ question_id: text.question_id, answer_text: 'Fixture answer' }, choice,
            { question_id: json.question_id, answer_value: { values: [String(json.question_option_id)] } }],
        crossTemplateQuestionId: unrelated.questions.choice.question_id,
        crossTemplateAnswer: unrelated.questions.choice,
        foreignQuestionOptionId: Number(foreignOption.question_option_id),
        classification: { validAnswers, noMatchAnswers,
            absentValues: { questionId: String(fixture.absentQuestionId), optionValue: 'missing-option' } },
        absentValues: { questionId: String(fixture.absentQuestionId), optionValue: 'missing-option',
            medicalRecordId: 999999991, patientId: 999999992, templateId: '999999993' },
    };
}

function deleteUser({ expectedDatabaseName: db, phone }) {
    const person = query(db, "SELECT ma_nguoi FROM nguoi WHERE so_dien_thoai=:'phone';", { phone });
    if (!person) return { deleted: true };
    for (const id of lines(query(db, "SELECT ma_ho_so FROM hosobenhan WHERE ma_benh_nhan=:'person';", { person }))) {
        recordCleanup(db, id);
    }
    purge(db, `
        DELETE FROM phiendangnhap WHERE ma_tai_khoan IN (SELECT ma_tai_khoan FROM taikhoan WHERE ma_nguoi=:'person');
        DELETE FROM taikhoan WHERE ma_nguoi=:'person';
        DELETE FROM nhanvien WHERE ma_nhan_vien=:'person';
        DELETE FROM benhnhan WHERE ma_benh_nhan=:'person';
        DELETE FROM nguoi WHERE ma_nguoi=:'person';
    `, { person });
    return { deleted: true };
}

function templateInUse(db, codeTemplate) {
    const patient = query(db, `
        WITH n AS (INSERT INTO nguoi (ho_ten, so_dien_thoai) VALUES ('Fixture patient', :'phone') RETURNING ma_nguoi)
        INSERT INTO benhnhan (ma_benh_nhan) SELECT ma_nguoi FROM n RETURNING ma_benh_nhan;
    `, { phone: '09' + randomInt(10000000, 100000000) });
    const account = query(db, `INSERT INTO taikhoan (ma_nguoi, ten_dang_nhap, mat_khau_ma_hoa, ma_vai_tro, trang_thai_hoat_dong)
        SELECT :'patient', 'fx_' || :'patient', 'fixture-disabled', (SELECT ma_vai_tro FROM vaitro WHERE ten_vai_tro='benh_nhan'), false
        RETURNING ma_tai_khoan;`, { patient });
    return prepareRecord({ expectedDatabaseName: db, patientId: account,
        assignedDoctorId: query(db, "SELECT ma_tai_khoan FROM taikhoan WHERE ten_dang_nhap='fixture_doctor';"),
        templateId: codeTemplate, status: 'in_progress' }).fixtureId;
}

module.exports = {
    assertTestDatabase({ expectedDatabaseName: db }) {
        const actual = query(db, 'SELECT database_name FROM mayday_isolated_test_target WHERE database_name=current_database();');
        return { isTestDatabase: actual === db, databaseName: actual };
    },
    getRoleIds({ expectedDatabaseName: db }) {
        return JSON.parse(query(db, `
            SELECT json_object_agg(role_name, ma_vai_tro) FROM (
                SELECT ma_vai_tro, CASE ten_vai_tro WHEN 'admin' THEN 'admin' WHEN 'benh_nhan' THEN 'patient'
                    WHEN 'bac_si' THEN 'doctor' WHEN 'dieu_duong' THEN 'nurse' WHEN 'ky_thuat_vien' THEN 'technician' END AS role_name
                FROM vaitro
            ) roles WHERE role_name IS NOT NULL;
        `));
    },
    promoteUser({ expectedDatabaseName: db, phone, roleId }) {
        const result = Number(query(db, `
            UPDATE taikhoan t SET ma_vai_tro=:'roleId' FROM nguoi n
            WHERE n.ma_nguoi=t.ma_nguoi AND n.so_dien_thoai=:'phone' RETURNING t.ma_vai_tro;
        `, { phone, roleId }));
        // Bác sĩ, điều dưỡng trong DB chung cần hồ sơ nhân viên thì mới tiếp nhận và ghi bệnh án được.
        ensureStaff(db, query(db, `
            SELECT n.ma_nguoi FROM nguoi n JOIN taikhoan t ON t.ma_nguoi=n.ma_nguoi JOIN vaitro v ON v.ma_vai_tro=t.ma_vai_tro
            WHERE n.so_dien_thoai=:'phone' AND v.ten_vai_tro IN ('bac_si','dieu_duong');
        `, { phone }));
        return { roleId: result };
    },
    setUserActive({ expectedDatabaseName: db, phone, isActive }) {
        query(db, `UPDATE taikhoan t SET trang_thai_hoat_dong=:'isActive' FROM nguoi n
                   WHERE n.ma_nguoi=t.ma_nguoi AND n.so_dien_thoai=:'phone';`, { phone, isActive });
    },
    deleteUser,
    prepareStaffFixture,
    softDeleteUser({ expectedDatabaseName: db, phone }) {
        query(db, `UPDATE taikhoan SET trang_thai_hoat_dong=false
                   WHERE ma_nguoi IN (SELECT ma_nguoi FROM nguoi WHERE so_dien_thoai=:'phone');`, { phone });
    },
    getExpiredToken({ expectedDatabaseName: db, phone }) {
        const subject = query(db, `SELECT t.ten_dang_nhap FROM taikhoan t JOIN nguoi n ON n.ma_nguoi=t.ma_nguoi
                                   WHERE n.so_dien_thoai=:'phone';`, { phone });
        const testKey = process.env.MAYDAY_TEST_SIGNING_KEY;
        if (!subject || !testKey || testKey.length < 32) {
            throw new Error('An expired fixture requires a suite account and the ephemeral test signing key.');
        }
        const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
        const now = Math.floor(Date.now() / 1000);
        const signed = encode({ alg: 'HS256', typ: 'JWT' }) + '.' +
            encode({ sub: subject, jti: randomUUID(), iat: now - 120, exp: now - 60 });
        return { token: signed + '.' + createHmac('sha256', testKey).update(signed).digest('base64url') };
    },
    // OTP chỉ lưu dạng băm trong DB chung; profile test ghi mã ra nhật ký server để adapter đọc lại.
    getOtp({ expectedDatabaseName: db, phone }) {
        checkTarget(db);
        const log = readFileSync(process.env.MAYDAY_TEST_SERVER_LOG, 'utf8');
        const codes = [...log.matchAll(/OTP khôi phục mật khẩu cho (\S+): (\d{6})/g)].filter(match => match[1] === phone);
        return codes.length ? codes.at(-1)[2] : '';
    },
    // Bản dùng DB chung không có móc giả lập lỗi SMS, lỗi lưu trữ hay tua đồng hồ.
    setOtpServiceFailure() {},
    advanceTestClock() {},
    setMinioFailure() {},
    resetTestHooks() {},
    cleanupTestFixtures({ expectedDatabaseName: db }) {
        for (const fixture of staffFixtures.splice(0)) deleteOrganization(db, fixture);
    },
    deleteTestRole({ expectedDatabaseName: db, name }) {
        purge(db, `DELETE FROM vaitroquyenhan WHERE ma_vai_tro IN (SELECT ma_vai_tro FROM vaitro WHERE ten_vai_tro=:'name' AND ma_vai_tro>4);
                   DELETE FROM vaitro WHERE ten_vai_tro=:'name' AND ma_vai_tro>4;`, { name });
    },
    prepareBranchDependencies({ expectedDatabaseName: db, branchId }) {
        const departmentId = Number(query(db, `
            INSERT INTO khoaphong (ten_khoa_phong, loai_khoa, ma_chi_nhanh)
            VALUES (:'name', 'Lâm sàng', :'branchId') RETURNING ma_khoa_phong;
        `, { branchId, name: 'Fixture ' + randomUUID().slice(0, 8) }));
        return { department_id: departmentId };
    },
    cleanupWeek3Resources({ expectedDatabaseName: db, branchIds = [], roleIds = [], permissionIds = [] }) {
        purge(db, `
            DELETE FROM vaitroquyenhan WHERE (ma_vai_tro>4 AND ma_vai_tro=ANY(string_to_array(:'roles',',')::bigint[]))
                OR ma_quyen_han=ANY(string_to_array(:'permissions',',')::bigint[]);
            DELETE FROM quyenhan WHERE ma_quyen_han=ANY(string_to_array(:'permissions',',')::bigint[]);
            DELETE FROM vaitro WHERE ma_vai_tro>4 AND ma_vai_tro=ANY(string_to_array(:'roles',',')::bigint[]);
            DELETE FROM phongkham WHERE ma_chi_nhanh=ANY(string_to_array(:'branches',',')::bigint[]);
            DELETE FROM khoaphong WHERE ma_chi_nhanh=ANY(string_to_array(:'branches',',')::bigint[]);
            DELETE FROM chinhanh WHERE ma_chi_nhanh=ANY(string_to_array(:'branches',',')::bigint[]);
        `, { roles: roleIds.join(','), permissions: permissionIds.join(','), branches: branchIds.join(',') });
    },
    restoreRolePermission({ expectedDatabaseName: db, roleId, permissionId }) {
        query(db, `INSERT INTO vaitroquyenhan (ma_vai_tro, ma_quyen_han) VALUES (:'roleId', :'permissionId')
                   ON CONFLICT (ma_vai_tro, ma_quyen_han) DO NOTHING;`, { roleId, permissionId });
    },
    prepareWeek4OrganizationDependency({ expectedDatabaseName: db, kind, codeTemplate, departmentId, roomId }) {
        if (kind === 'template_in_use') return { fixtureId: templateInUse(db, codeTemplate) };
        if (kind === 'staff_department' || kind === 'staff_room') {
            const phone = '09' + randomInt(10000000, 100000000);
            const staffId = Number(query(db, `
                WITH person AS (
                    INSERT INTO nguoi (ho_ten, so_dien_thoai) VALUES ('Organization fixture staff', :'phone') RETURNING ma_nguoi
                ), staff AS (
                    INSERT INTO nhanvien (ma_nhan_vien, ma_chi_nhanh, ma_khoa_phong, ma_phong_kham)
                    SELECT ma_nguoi, (SELECT ma_chi_nhanh FROM khoaphong WHERE ma_khoa_phong=:'departmentId'),
                           :'departmentId', NULLIF(:'roomId','')::bigint FROM person
                )
                INSERT INTO taikhoan (ma_nguoi, ma_vai_tro, ten_dang_nhap, mat_khau_ma_hoa, trang_thai_hoat_dong)
                SELECT ma_nguoi, (SELECT ma_vai_tro FROM vaitro WHERE ten_vai_tro='bac_si'), :'phone', 'fixture-disabled', false
                FROM person RETURNING ma_tai_khoan;
            `, { phone, departmentId, roomId: roomId ?? '' }));
            return { staffId, fixtureId: trackFixture(() => deleteUser({ expectedDatabaseName: db, phone })) };
        }
        if (kind !== 'template_tree') throw new Error('Unsupported organization fixture: ' + kind);
        const suffix = randomUUID().slice(0, 8).toUpperCase();
        const questionIds = ['QA_' + suffix, 'QB_' + suffix];
        const sectionIds = lines(query(db, `
            WITH template AS (
                SELECT ma_mau FROM maubieu WHERE (ma_code=:'code' OR ma_mau::text=:'code') AND trang_thai='NHAP'
                ORDER BY phien_ban DESC LIMIT 1
            ), parts AS (
                INSERT INTO phanmau (ma_mau, tieu_de, thu_tu)
                SELECT ma_mau, 'Fixture section ' || n, 900 + n FROM template, generate_series(1, 2) n
                RETURNING ma_phan, ma_mau, thu_tu
            ), questions AS (
                INSERT INTO cauhoi (ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, thu_tu)
                SELECT ma_mau, ma_phan, CASE thu_tu WHEN 901 THEN :'qa' ELSE :'qb' END, 'Fixture question',
                       CASE thu_tu WHEN 901 THEN 'CHON_MOT' ELSE 'CHU' END, 1 FROM parts RETURNING ma_cau_hoi, loai_cau_hoi
            ), options AS (
                INSERT INTO luachon (ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu)
                SELECT ma_cau_hoi, loai_cau_hoi, 'YES', 'Yes', 1 FROM questions WHERE loai_cau_hoi='CHON_MOT'
            )
            SELECT ma_phan FROM parts ORDER BY thu_tu;
        `, { code: codeTemplate, qa: questionIds[0], qb: questionIds[1] }));
        return { sectionIds, questionIds, fixtureId: trackFixture(() => purge(db, `
            DELETE FROM luachon WHERE ma_cau_hoi IN (SELECT ma_cau_hoi FROM cauhoi WHERE ma_phan=ANY(string_to_array(:'ids',',')::bigint[]));
            DELETE FROM cauhoi WHERE ma_phan=ANY(string_to_array(:'ids',',')::bigint[]);
            DELETE FROM phanmau WHERE ma_phan=ANY(string_to_array(:'ids',',')::bigint[]);
        `, { ids: sectionIds.join(',') })) };
    },
    cleanupWeek4OrganizationDependencies({ fixtureIds }) { return cleanupTracked(fixtureIds); },
    prepareWeek5TemplateUsage({ expectedDatabaseName: db, codeTemplate }) {
        return { fixtureIds: [templateInUse(db, codeTemplate)] };
    },
    cleanupWeek5Fixtures({ fixtureIds }) { return cleanupTracked(fixtureIds); },
    prepareUserWithLinkedData({ expectedDatabaseName: db, phone }) {
        const patientId = query(db, `SELECT t.ma_tai_khoan FROM taikhoan t JOIN nguoi n ON n.ma_nguoi=t.ma_nguoi
                                     WHERE n.so_dien_thoai=:'phone' LIMIT 1;`, { phone });
        return prepareRecord({ expectedDatabaseName: db, patientId, status: 'pending' });
    },
    prepareWeek6Fixtures,
    prepareWeek6MedicalRecord: prepareRecord,
    cleanupWeek6Fixtures({ expectedDatabaseName: db, fixtureIds, medicalRecordIds = [], patientIds = [] }) {
        cleanupTracked(fixtureIds);
        const owned = lines(query(db, `SELECT h.ma_ho_so FROM hosobenhan h JOIN taikhoan t ON t.ma_nguoi=h.ma_benh_nhan
                                       WHERE t.ma_tai_khoan=ANY(string_to_array(:'patients',',')::bigint[]);`,
            { patients: patientIds.join(',') }));
        for (const id of new Set([...medicalRecordIds, ...owned].map(String))) recordCleanup(db, id);
        return { cleaned: true };
    },
    prepareWeek7Fixtures,
    prepareWeek7MedicalRecord: prepareRecord,
    cleanupWeek7Fixtures({ fixtureIds }) { return cleanupTracked(fixtureIds); },
    prepareWeek8LesionPhoto({ expectedDatabaseName: db, uniquePrefix, patientId, medicalRecordId, episodeId, locationId }) {
        checkTarget(db);
        const fileUrl = '/api/image-attachments/test/' + uniquePrefix;
        const key = 'records/' + medicalRecordId + '/fixture-' + randomUUID() + '.png';
        const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1xcAAAAASUVORK5CYII=', 'base64');
        const file = path.join(process.env.MAYDAY_STORAGE_PATH, key);
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, image);
        const photo = JSON.parse(query(db, `
            WITH attachment AS (
                INSERT INTO tepdinhkem (ma_ho_so, ma_tai_khoan, ten_tep_goc, duong_dan_luu_tru, duong_dan_url,
                                        dinh_dang_tep, loai_phuong_tien, dung_luong_byte)
                SELECT :'medicalRecordId', ma_tai_khoan, 'fixture.png', :'key', :'fileUrl', 'image/png', 'image', :'size'
                FROM taikhoan WHERE ma_tai_khoan=:'patientId' LIMIT 1 RETURNING ma_tep_dinh_kem
            ), photo AS (
                INSERT INTO anhchuptonthuong (ma_tep_dinh_kem, ma_dot_ton_thuong_da, ma_vi_tri_ton_thuong, thoi_diem_chup, moc_tien_trien)
                SELECT ma_tep_dinh_kem, :'episodeId', :'locationId', CURRENT_TIMESTAMP, 'start' FROM attachment
                RETURNING ma_anh, ma_tep_dinh_kem
            )
            SELECT json_build_object('photoId', ma_anh, 'attachmentId', ma_tep_dinh_kem) FROM photo;
        `, { fileUrl, key, size: image.length, patientId, medicalRecordId, episodeId, locationId }));
        return { ...photo, fileUrl, fixtureId: trackFixture(() => purge(db, `
            DELETE FROM anhchuptonthuong WHERE ma_anh=:'photoId';
            DELETE FROM tepdinhkem WHERE ma_tep_dinh_kem=:'attachmentId';
        `, photo)) };
    },
    cleanupWeek8Fixtures({ fixtureIds }) { return cleanupTracked(fixtureIds); },
    prepareWeek10Fixtures({ expectedDatabaseName: db, uniquePrefix }) {
        const template = createTemplate(db, uniquePrefix);
        return { fixtureIds: [template.fixtureId], templateId: template.code };
    },
    prepareWeek10MedicalRecord: prepareRecord,
    // Ghi kết quả cho một mục chỉ định như khi bác sĩ nhập (bản ghi kết quả + gắn vào mục chỉ định).
    prepareWeek10LabResult({ expectedDatabaseName: db, labRequestItemId, resultValue, concludedBy, resultNote }) {
        const id = lastLine(query(db, `
            BEGIN;
            SELECT set_config('mayday.ma_nguoi', COALESCE(NULLIF(:'doctor',''), ${FIXTURE_DOCTOR}::text), true) \\g /dev/null
            WITH item AS (
                SELECT i.ma_chi_dinh, i.ma_can_lam_sang, c.ma_phien_kham, v.loai_benh_an
                FROM chitietchidinhcanlamsang i JOIN chidinhcanlamsang c ON c.ma_chi_dinh=i.ma_chi_dinh
                JOIN phienkham v ON v.ma_phien_kham=c.ma_phien_kham WHERE i.ma_chi_tiet=:'item'
            ), result AS (
                INSERT INTO ketquacanlamsang (ma_phien_kham, loai_ket_qua_can_lam_sang, can_lam_sang_khac_ghi_chu, xet_nghiem_khac, thoi_diem_thuc_hien)
                SELECT ma_phien_kham, loai_benh_an, :'note', :'value', now() FROM item RETURNING ma_ket_qua_can_lam_sang, loai_ket_qua_can_lam_sang
            ), cap AS (
                INSERT INTO ketquacanlamsangcap (ma_ket_qua_can_lam_sang) SELECT ma_ket_qua_can_lam_sang FROM result WHERE loai_ket_qua_can_lam_sang='CAP'
            ), man AS (
                INSERT INTO ketquacanlamsangman (ma_ket_qua_can_lam_sang) SELECT ma_ket_qua_can_lam_sang FROM result WHERE loai_ket_qua_can_lam_sang='MAN'
            )
            SELECT ma_ket_qua_can_lam_sang FROM result;
            SELECT fn_ghi_ket_qua_chi_dinh(i.ma_chi_dinh, k.ma_ket_qua_can_lam_sang, ARRAY[i.ma_can_lam_sang])
            FROM chitietchidinhcanlamsang i, ketquacanlamsang k
            WHERE i.ma_chi_tiet=:'item' AND k.ma_ket_qua_can_lam_sang=(SELECT max(ma_ket_qua_can_lam_sang) FROM ketquacanlamsang) \\g /dev/null
            SELECT max(ma_ket_qua_can_lam_sang) FROM ketquacanlamsang;
            COMMIT;
        `, { item: labRequestItemId, value: resultValue ?? '', note: resultNote ?? '', doctor: personOf(db, concludedBy) }));
        return { fixtureId: trackFixture(() => purge(db, "DELETE FROM ketquacanlamsang WHERE ma_ket_qua_can_lam_sang=:'id';", { id })), resultId: Number(id) };
    },
    cleanupWeek10Fixtures({ fixtureIds }) { return cleanupTracked(fixtureIds); },
};
