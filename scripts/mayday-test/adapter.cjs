const { createHmac, randomInt, randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');

const database = process.env.MAYDAY_TEST_DB_NAME;
const fixtureCleanup = new Map();
const staffFixtures = [];
const branchDependencies = new Map();
const pgHost = '127.0.0.1';
const pgPort = process.env.MAYDAY_TEST_PG_PORT || '5432';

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

function recordCleanup(db, id) {
    query(db, `
        BEGIN;
        DELETE FROM mayday_answer_images WHERE answer_id IN
            (SELECT answer_id FROM mayday_medical_record_answers WHERE medical_record_id=:'id');
        DELETE FROM mayday_medical_record_answers WHERE medical_record_id=:'id';
        DELETE FROM nhatkyuashangngay WHERE ma_ho_so_man=:'id';
        DELETE FROM anhchuptonthuong WHERE ma_dot_ton_thuong_da IN
            (SELECT ma_dot_ton_thuong_da FROM dottonthuongda WHERE ma_ho_so_man=:'id')
            OR ma_tep_dinh_kem IN (SELECT ma_tep_dinh_kem FROM tepdinhkem WHERE ma_ho_so=:'id');
        DELETE FROM vitritonthuong WHERE ma_dot_ton_thuong_da IN
            (SELECT ma_dot_ton_thuong_da FROM dottonthuongda WHERE ma_ho_so_man=:'id');
        DELETE FROM dottonthuongda WHERE ma_ho_so_man=:'id';
        DELETE FROM mayday_answer_images WHERE attachment_id IN
            (SELECT ma_tep_dinh_kem FROM tepdinhkem WHERE ma_ho_so=:'id');
        DELETE FROM tepdinhkem WHERE ma_ho_so=:'id';
        DELETE FROM benhanmaydayman WHERE ma_ho_so=:'id';
        DELETE FROM hosobenhan WHERE ma_ho_so=:'id';
        COMMIT;
    `, { id });
}

function trackFixture(cleanup) {
    const id = randomUUID();
    fixtureCleanup.set(id, cleanup);
    return id;
}

function cleanupTracked(ids) {
    for (const id of ids) {
        if (!fixtureCleanup.has(id)) continue;
        fixtureCleanup.get(id)();
        fixtureCleanup.delete(id);
    }
    return { cleaned: true };
}

function createOrganizationFixture(db) {
    const fixture = JSON.parse(query(db, `
        WITH branch AS (
            INSERT INTO chinhanh (ten_chi_nhanh,dia_chi) VALUES (:'name', 'Local API fixture') RETURNING ma_chi_nhanh
        ), dept AS (
            INSERT INTO drmayday_departments (name,branch_id,payload)
            SELECT 'Test Department',ma_chi_nhanh,jsonb_build_object('name','Test Department') FROM branch RETURNING id,branch_id
        ), room AS (
            INSERT INTO phongkham (ma_chi_nhanh,ten_phong_kham) SELECT ma_chi_nhanh,'Test Room' FROM branch RETURNING ma_phong_kham
        ), room_meta AS (
            INSERT INTO drmayday_room_metadata (room_id,department_id)
            SELECT room.ma_phong_kham,dept.id FROM room,dept
        )
        SELECT json_build_object('branch_id',dept.branch_id,'department_id',dept.id,'room_id',room.ma_phong_kham) FROM dept,room;
    `, { name: 'API Fixture ' + randomUUID() }));
    staffFixtures.push(fixture);
    return fixture;
}

function prepareStaffFixture({ expectedDatabaseName: db }) {
    const main = createOrganizationFixture(db);
    const other = createOrganizationFixture(db);
    const deleted = createOrganizationFixture(db);
    query(db, "DELETE FROM phongkham WHERE ma_phong_kham=:'room_id';", deleted);
    query(db, "DELETE FROM drmayday_departments WHERE id=:'department_id';", deleted);
    query(db, "DELETE FROM chinhanh WHERE ma_chi_nhanh=:'branch_id';", deleted);
    return { ...main, other_branch_department_id: other.department_id, other_department_room_id: other.room_id,
        deleted_branch_id: deleted.branch_id, deleted_department_id: deleted.department_id };
}

function prepareWeek7Fixtures({ expectedDatabaseName: db, uniquePrefix }) {
    const templateId = Number(query(db, "SELECT nextval('mayday_fixture_id_seq');"));
    const code = String(templateId);
    const rows = JSON.parse(query(db, `
        WITH questions AS (
            INSERT INTO mayday_test_questions (question_id, template_id, question_type, option_ids)
            SELECT nextval('mayday_fixture_id_seq'), :'templateId', def.kind, def.options
            FROM (VALUES ('radio',ARRAY[1]::bigint[]), ('text','{}'::bigint[]),
                         ('json','{}'::bigint[]), ('radio',ARRAY[2]::bigint[])) def(kind,options)
            RETURNING *
        )
        SELECT json_agg(json_build_object('question_id',question_id,'question_option_id',option_ids[1])
                        ORDER BY question_id) FROM questions;
    `, { templateId }));
    const [choice, text, json, foreignOption] = rows.map(question => ({ ...question, question_id: String(question.question_id) }));
    const payload = { id: templateId, code_template: code, name: 'API fixture ' + uniquePrefix.slice(0, 45), is_active: '1', record_type: 'MAN',
        sections: [{ section_id: templateId, questions: [choice, text, json, foreignOption].map((question, index) => ({
            question_id: question.question_id, type_question: ['radio', 'text', 'json', 'radio'][index],
            options: question.question_option_id === null ? [] : [{ id: question.question_option_id }]
        })) }] };
    query(db, "INSERT INTO drmayday_templates (code_template,payload) VALUES (:'code',:'payload'::jsonb);",
        { code, payload: JSON.stringify(payload) });
    const fixtureId = trackFixture(() => query(db, `
        BEGIN;
        DELETE FROM mayday_test_questions WHERE template_id=:'templateId';
        DELETE FROM drmayday_templates WHERE code_template=:'code';
        COMMIT;
    `, { code, templateId }));
    const absentQuestionId = query(db, "SELECT nextval('mayday_fixture_id_seq');");
    return { fixtureIds: [fixtureId], template: { id: code, code, name: payload.name },
        questions: { choice, text, json, foreignOption }, absentQuestionId };
}

function prepareRecord({ expectedDatabaseName: db, patientId, assignedDoctorId, createdBy, templateId, status }) {
    const medicalRecordId = Number(query(db, `
        WITH record AS (
            INSERT INTO hosobenhan (ma_benh_nhan,ma_bac_si,ma_nguoi_tao,loai_benh_an,ma_bieu_mau,trang_thai)
            VALUES (:'patientId',NULLIF(:'assignedDoctorId','')::bigint,:'createdBy','MAN',:'templateId',:'status')
            RETURNING ma_ho_so
        )
        INSERT INTO benhanmaydayman (ma_ho_so) SELECT ma_ho_so FROM record RETURNING ma_ho_so;
    `, { patientId, assignedDoctorId, createdBy: createdBy ?? patientId, templateId, status }));
    const fixtureId = trackFixture(() => recordCleanup(db, medicalRecordId));
    return { fixtureId, medicalRecordId, record: { medical_record_id: medicalRecordId, status } };
}

function templateUsage(db, codeTemplate) {
    const key = randomUUID();
    query(db, "INSERT INTO drmayday_template_usage (code_template,fixture_key) VALUES (:'codeTemplate',:'key');",
        { codeTemplate, key });
    return trackFixture(() => query(db, "DELETE FROM drmayday_template_usage WHERE fixture_key=:'key';", { key }));
}

function prepareWeek6Fixtures(args) {
    const db = args.expectedDatabaseName;
    const fixture = prepareWeek7Fixtures(args);
    const inactive = prepareWeek7Fixtures({ ...args, uniquePrefix: args.uniquePrefix + '_inactive' });
    const unrelated = prepareWeek7Fixtures({ ...args, uniquePrefix: args.uniquePrefix + '_unrelated' });
    query(db, "UPDATE drmayday_templates SET payload=jsonb_set(payload,'{is_active}','0'::jsonb) WHERE code_template=:'code';",
        { code: inactive.template.code });
    const ids = JSON.parse(query(db, `
        SELECT json_agg(json_build_object('question_id',ma_cau_hoi_sang_loc,'question_text',noi_dung_cau_hoi,
                         'type_question',loai_cau_hoi,'options',lua_chon_json::json) ORDER BY thu_tu_hien_thi)
        FROM cauhoisangloc WHERE trang_thai_hoat_dong;
    `));
    const validAnswers = ids.slice(0, 3).map(question => ({
        question_id: String(question.question_id), option_value: question.options[0].value
    }));
    const noMatchAnswers = validAnswers.map(answer => ({ ...answer }));
    validAnswers[0].option_value = ids[0].options[1].value;
    const { choice, text, json, foreignOption } = fixture.questions;
    return { ...fixture, fixtureIds: [...fixture.fixtureIds, ...inactive.fixtureIds, ...unrelated.fixtureIds],
        inactiveTemplateId: inactive.template.id, screeningQuestions: ids,
        recordQuestions: [text, choice, json],
        recordAnswers: [{ question_id: text.question_id, answer_text: 'Fixture answer' }, choice,
            { question_id: json.question_id, answer_json: { value: 'fixture' } }],
        crossTemplateQuestionId: unrelated.questions.choice.question_id,
        crossTemplateAnswer: unrelated.questions.choice,
        foreignQuestionOptionId: Number(foreignOption.question_option_id),
        classification: { validAnswers, noMatchAnswers,
            absentValues: { questionId: String(fixture.absentQuestionId), optionValue: 'missing-option' } },
        absentValues: { questionId: String(fixture.absentQuestionId), optionValue: 'missing-option',
            medicalRecordId: 999999991, patientId: 999999992, templateId: '999999993' },
    };
}

module.exports = {
    assertTestDatabase({ expectedDatabaseName: db }) {
        const actual = query(db, 'SELECT database_name FROM mayday_isolated_test_target WHERE database_name=current_database();');
        return { isTestDatabase: actual === db, databaseName: actual };
    },
    getRoleIds({ expectedDatabaseName: db }) {
        return JSON.parse(query(db, `
            SELECT json_object_agg(role_name,ma_vai_tro) FROM (
                SELECT ma_vai_tro, CASE ten_vai_tro
                    WHEN 'admin' THEN 'admin' WHEN 'benh_nhan' THEN 'patient'
                    WHEN 'bac_si' THEN 'doctor' WHEN 'dieu_duong' THEN 'nurse'
                    WHEN 'ky_thuat_vien' THEN 'technician' END AS role_name
                FROM vaitro
            ) roles WHERE role_name IS NOT NULL;
        `));
    },
    promoteUser({ expectedDatabaseName: db, phone, roleId }) {
        return { roleId: Number(query(db, `
            UPDATE taikhoan t SET ma_vai_tro=:'roleId' FROM nguoi n
            WHERE n.ma_nguoi=t.ma_nguoi AND n.so_dien_thoai=:'phone' RETURNING t.ma_vai_tro;
        `, { phone, roleId })) };
    },
    setUserActive({ expectedDatabaseName: db, phone, isActive }) {
        query(db, `
            UPDATE taikhoan t SET trang_thai_hoat_dong=:'isActive' FROM nguoi n
            WHERE n.ma_nguoi=t.ma_nguoi AND n.so_dien_thoai=:'phone';
        `, { phone, isActive });
    },
    deleteUser({ expectedDatabaseName: db, phone }) {
        const person = query(db, "SELECT ma_nguoi FROM nguoi WHERE so_dien_thoai=:'phone';", { phone });
        if (!person) return { deleted: true };
        const ids = query(db, "SELECT ma_ho_so FROM hosobenhan WHERE ma_benh_nhan=:'person';", { person });
        for (const id of ids.split('\n').filter(Boolean)) recordCleanup(db, id);
        query(db, `
            BEGIN;
            UPDATE hosobenhan SET ma_bac_si=NULL WHERE ma_bac_si=:'person';
            UPDATE vaitroquyenhan SET ma_nguoi_gan=NULL WHERE ma_nguoi_gan=:'person';
            DELETE FROM ketquasangloc WHERE ma_nguoi_thuc_hien=:'person' OR ma_benh_nhan=:'person';
            DELETE FROM mayday_answer_images WHERE attachment_id IN (
                SELECT ma_tep_dinh_kem FROM tepdinhkem t JOIN taikhoan a ON a.ma_tai_khoan=t.ma_tai_khoan
                WHERE a.ma_nguoi=:'person');
            DELETE FROM anhchuptonthuong WHERE ma_tep_dinh_kem IN (
                SELECT ma_tep_dinh_kem FROM tepdinhkem t JOIN taikhoan a ON a.ma_tai_khoan=t.ma_tai_khoan
                WHERE a.ma_nguoi=:'person');
            DELETE FROM tepdinhkem WHERE ma_tai_khoan IN (SELECT ma_tai_khoan FROM taikhoan WHERE ma_nguoi=:'person');
            DELETE FROM taikhoan WHERE ma_nguoi=:'person';
            DELETE FROM benhnhan WHERE ma_benh_nhan=:'person';
            DELETE FROM nguoi WHERE ma_nguoi=:'person';
            COMMIT;
        `, { person });
        return { deleted: true };
    },
    prepareStaffFixture,
    softDeleteUser({ expectedDatabaseName: db, phone }) {
        query(db, "DELETE FROM taikhoan WHERE ma_nguoi IN (SELECT ma_nguoi FROM nguoi WHERE so_dien_thoai=:'phone');", { phone });
    },
    getExpiredToken({ expectedDatabaseName: db, phone }) {
        const subject = query(db, `
            SELECT t.ten_dang_nhap FROM taikhoan t JOIN nguoi n ON n.ma_nguoi=t.ma_nguoi
            WHERE n.so_dien_thoai=:'phone';
        `, { phone });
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
    getOtp({ expectedDatabaseName: db, phone }) {
        return query(db, "SELECT code FROM mayday_test_otp WHERE phone=:'phone';", { phone });
    },
    setOtpServiceFailure({ expectedDatabaseName: db, enabled }) {
        query(db, `
            INSERT INTO mayday_test_hooks (hook_name,enabled) VALUES ('otp_failure',:'enabled')
            ON CONFLICT (hook_name) DO UPDATE SET enabled=excluded.enabled;
        `, { enabled });
    },
    advanceTestClock({ expectedDatabaseName: db, milliseconds }) {
        query(db, "UPDATE mayday_isolated_test_target SET clock_offset_ms=clock_offset_ms+:'milliseconds'::bigint;", { milliseconds });
    },
    cleanupTestFixtures({ expectedDatabaseName: db }) {
        for (const fixture of staffFixtures.splice(0)) {
            query(db, `
                BEGIN;
                DELETE FROM phongkham WHERE ma_phong_kham=:'room_id';
                DELETE FROM drmayday_departments WHERE id=:'department_id';
                DELETE FROM chinhanh WHERE ma_chi_nhanh=:'branch_id';
                COMMIT;
            `, fixture);
        }
    },
    deleteTestRole({ expectedDatabaseName: db, name }) {
        query(db, "DELETE FROM vaitro WHERE ten_vai_tro=:'name' AND ma_vai_tro>5;", { name });
    },
    resetTestHooks({ expectedDatabaseName: db }) {
        query(db, `
            BEGIN;
            DELETE FROM mayday_test_hooks WHERE hook_name IN ('minio_failure','otp_failure');
            DELETE FROM mayday_test_otp;
            UPDATE mayday_isolated_test_target SET clock_offset_ms=0 WHERE clock_offset_ms<>0;
            COMMIT;
        `);
    },
    setMinioFailure({ expectedDatabaseName: db, enabled }) {
        query(db, `
            INSERT INTO mayday_test_hooks (hook_name,enabled) VALUES ('minio_failure',:'enabled')
            ON CONFLICT (hook_name) DO UPDATE SET enabled=excluded.enabled;
        `, { enabled });
    },
    prepareBranchDependencies({ expectedDatabaseName: db, branchId }) {
        const departmentId = Number(query(db, `
            INSERT INTO drmayday_departments (name,branch_id,payload)
            VALUES (:'name',:'branchId',jsonb_build_object('name',:'name')) RETURNING id;
        `, { branchId, name: randomUUID() }));
        branchDependencies.set(Number(branchId), departmentId);
        return { department_id: departmentId };
    },
    cleanupWeek3Resources({ expectedDatabaseName: db, branchIds = [], roleIds = [], permissionIds = [] }) {
        for (const branchId of branchIds) {
            const id = branchDependencies.get(Number(branchId));
            if (id) query(db, "DELETE FROM drmayday_departments WHERE id=:'id';", { id });
            branchDependencies.delete(Number(branchId));
        }
        query(db, `
            BEGIN;
            DELETE FROM vaitroquyenhan
             WHERE ma_vai_tro IN (SELECT ma_vai_tro FROM vaitro WHERE ma_vai_tro>5 AND ma_vai_tro=ANY(string_to_array(:'roles',',')::bigint[]))
                OR ma_quyen_han=ANY(string_to_array(:'permissions',',')::bigint[]);
            DELETE FROM quyenhan WHERE ma_quyen_han=ANY(string_to_array(:'permissions',',')::bigint[]);
            DELETE FROM vaitro WHERE ma_vai_tro>5 AND ma_vai_tro=ANY(string_to_array(:'roles',',')::bigint[]);
            DELETE FROM chinhanh WHERE ma_chi_nhanh=ANY(string_to_array(:'branches',',')::bigint[]);
            COMMIT;
        `, { roles: roleIds.join(','), permissions: permissionIds.join(','), branches: branchIds.join(',') });
    },
    restoreRolePermission({ expectedDatabaseName: db, roleId, permissionId }) {
        query(db, `
            INSERT INTO vaitroquyenhan (ma_vai_tro,ma_quyen_han) VALUES (:'roleId',:'permissionId')
            ON CONFLICT (ma_vai_tro,ma_quyen_han) DO NOTHING;
        `, { roleId, permissionId });
    },
    prepareWeek4OrganizationDependency({ expectedDatabaseName: db, kind, codeTemplate, departmentId, roomId }) {
        if (kind === 'template_in_use') return { fixtureId: templateUsage(db, codeTemplate) };
        if (kind === 'staff_department' || kind === 'staff_room') {
            const phone = '09' + randomInt(10000000, 100000000);
            const statement = [
                "WITH person AS (INSERT INTO nguoi(ho_ten,so_dien_thoai)",
                " VALUES ('Organization fixture staff',:'phone') RETURNING ma_nguoi), account AS (",
                " INSERT INTO taikhoan(ma_nguoi,ma_vai_tro,ten_dang_nhap,mat_khau_ma_hoa,trang_thai_hoat_dong)",
                " SELECT ma_nguoi,(SELECT ma_vai_tro FROM vaitro WHERE ten_vai_tro='bac_si'),:'phone','fixture-disabled',false",
                " FROM person RETURNING ma_tai_khoan)",
                "INSERT INTO drmayday_staff_assignments(account_id,branch_id,department_id,room_id)",
                "SELECT ma_tai_khoan,(SELECT branch_id FROM drmayday_departments WHERE id=:'departmentId'),",
                "       :'departmentId',NULLIF(:'roomId','')::bigint FROM account RETURNING account_id;",
            ].join('\n');
            const staffId = Number(query(db, statement, { phone, departmentId, roomId }));
            return { staffId, fixtureId: trackFixture(() => module.exports.deleteUser({ expectedDatabaseName: db, phone })) };
        }
        if (kind !== 'template_tree') throw new Error('Unsupported organization fixture: ' + kind);
        const suffix = randomUUID().slice(0, 8);
        const sectionIds = ['1', '2'].map(() => query(db, "SELECT nextval('drmayday_nested_id_seq');"));
        const questionIds = ['QA_' + suffix, 'QB_' + suffix];
        const sections = sectionIds.map((id, index) => ({
            section_id: id, id, title: 'Fixture section ' + (index + 1), order: String(index + 1),
            questions: [{ question_id: questionIds[index], id: questionIds[index], question_text: 'Fixture question',
                type_question: index ? 'text' : 'radio', order: '1',
                options: index ? [] : [{ option_text: 'Yes', option_value: 'yes', order: '1' }] }],
        }));
        query(db, "UPDATE drmayday_templates SET payload=jsonb_set(payload,'{sections}',:'sections'::jsonb) WHERE code_template=:'codeTemplate';",
            { codeTemplate, sections: JSON.stringify(sections) });
        return { sectionIds, questionIds, fixtureId: trackFixture(() => query(db,
            "UPDATE drmayday_templates SET payload=jsonb_set(payload,'{sections}','[]'::jsonb) WHERE code_template=:'codeTemplate';",
            { codeTemplate })) };
    },
    cleanupWeek4OrganizationDependencies({ fixtureIds }) { return cleanupTracked(fixtureIds); },
    prepareWeek5TemplateUsage({ expectedDatabaseName: db, codeTemplate }) {
        return { fixtureIds: [templateUsage(db, codeTemplate)] };
    },
    cleanupWeek5Fixtures({ fixtureIds }) { return cleanupTracked(fixtureIds); },
    prepareUserWithLinkedData({ expectedDatabaseName: db, phone }) {
        const patientId = query(db, "SELECT ma_nguoi FROM nguoi WHERE so_dien_thoai=:'phone';", { phone });
        return prepareRecord({ expectedDatabaseName: db, patientId, templateId: 'LINKED_FIXTURE', status: 'pending' });
    },
    prepareWeek6Fixtures,
    prepareWeek6MedicalRecord: prepareRecord,
    cleanupWeek6Fixtures({ expectedDatabaseName: db, fixtureIds, medicalRecordIds, patientIds }) {
        cleanupTracked(fixtureIds);
        const ownedRecords = query(db, `
            SELECT ma_ho_so FROM hosobenhan WHERE ma_benh_nhan=ANY(string_to_array(:'patients',',')::bigint[]);
        `, { patients: patientIds.join(',') }).split('\n').filter(Boolean);
        for (const id of new Set([...medicalRecordIds, ...ownedRecords].map(String))) recordCleanup(db, id);
        return { cleaned: true };
    },
    prepareWeek7Fixtures,
    prepareWeek7MedicalRecord: prepareRecord,
    cleanupWeek7Fixtures({ fixtureIds }) { return cleanupTracked(fixtureIds); },
    prepareWeek8LesionPhoto({ expectedDatabaseName: db, uniquePrefix, patientId, medicalRecordId, episodeId, locationId }) {
        const fileUrl = '/api/image-attachments/test/' + uniquePrefix;
        const image = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1xcAAAAASUVORK5CYII=';
        const photo = JSON.parse(query(db, `
            WITH attachment AS (
                INSERT INTO tepdinhkem (ma_ho_so,ma_tai_khoan,ten_tep_goc,duong_dan_luu_tru,duong_dan_url,
                                        dinh_dang_tep,loai_phuong_tien,dung_luong_byte,noi_dung_tep)
                SELECT :'medicalRecordId', ma_tai_khoan, 'fixture.png', :'fileUrl', :'fileUrl',
                       'image/png','image',octet_length(decode(:'image','base64')),decode(:'image','base64')
                FROM taikhoan WHERE ma_nguoi=:'patientId' RETURNING ma_tep_dinh_kem
            ), photo AS (
                INSERT INTO anhchuptonthuong (ma_tep_dinh_kem,ma_dot_ton_thuong_da,ma_vi_tri_ton_thuong,thoi_diem_chup,moc_tien_trien)
                SELECT ma_tep_dinh_kem,:'episodeId',:'locationId',CURRENT_TIMESTAMP,'start' FROM attachment
                RETURNING ma_anh,ma_tep_dinh_kem
            )
            SELECT json_build_object('photoId',ma_anh,'attachmentId',ma_tep_dinh_kem) FROM photo;
        `, { fileUrl, image, patientId, medicalRecordId, episodeId, locationId }));
        return { ...photo, fileUrl, fixtureId: trackFixture(() => query(db, `
            BEGIN;
            DELETE FROM anhchuptonthuong WHERE ma_anh=:'photoId';
            DELETE FROM tepdinhkem WHERE ma_tep_dinh_kem=:'attachmentId';
            COMMIT;
        `, photo)) };
    },
    cleanupWeek8Fixtures({ fixtureIds }) { return cleanupTracked(fixtureIds); },
};
