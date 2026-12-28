import { test, expect, type Page } from '@playwright/test';

type Actor = 'admin' | 'doctor' | 'patient';
async function workspace(page: Page, actor: Actor = 'admin', signedIn = true) {
  const user = { id: actor === 'patient' ? 12 : 1, full_name: 'Nguyễn Thị Minh Anh', phone: '0900000001',
    kind: actor === 'patient' ? 'patient' : 'staff', role_name: actor === 'doctor' ? 'bac_si' : actor };
  let profile = { ...user, gender: 'other', is_active: true, date_of_birth: '1990-01-01', work_place: 'Phòng khám' };
  const calls: { path: string; method: string; body: any }[] = [];
  const records = [{ medical_record_id: 32, patient_id: 12, patient_name: 'Lê Chi', record_type: 'TUY_CHINH',
    status: 'in_progress', template_id: 'TMPL_UI_TEST', created_at: '2026-12-01', assigned_doctor_id: 1, assigned_doctor_name: 'Nguyễn Thị Minh Anh', clinical_access: true },
    { medical_record_id: 33, patient_id: 13, patient_name: 'Nguyễn Văn An', record_type: 'CAP', status: 'pending', created_at: '2026-12-02', clinical_access: false }];
  let visits = [{ id: 7, number: 1, visit_date: '2026-12-01', doctor_id: 1, doctor_name: user.full_name, summary: 'Nội dung đã lưu' }];
  let answers: any[] = [];
  const template = { id: 5, code_template: 'TMPL_UI_TEST', name: 'Phiếu theo dõi', template_type: 'BENH_AN', status: 'DANG_DUNG', version: 1, sections: [
    { section_id: '1', title: 'Triệu chứng', order: '1', questions: [
      { question_id: 'HIVES', answer_question_id: 101, question_text: 'Có sẩn phù không?', order: '1', type_question: 'select', is_required: true,
        options: [{ id: 201, option_value: 'yes', option_text: 'Có' }, { id: 202, option_value: 'no', option_text: 'Không' }] },
      { question_id: 'DETAIL', answer_question_id: 102, question_text: 'Mô tả sẩn phù', order: '2', type_question: 'text', is_required: true,
        parent_question_id: 'HIVES', show_if_answer: '["yes"]' },
    ] },
  ] };
  const scores: any[] = [];
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  if (signedIn) await page.addInitScript(() => sessionStorage.setItem('drmayday.token', 'ui-test-token'));
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url()), path = url.pathname.replace('/api/v1', ''), method = request.method();
    const body = request.postData() ? request.postDataJSON() : undefined;
    calls.push({ path: path + url.search, method, body });
    let data: any = null;
    if (path === '/session') data = { user };
    else if (path === '/profile') {
      if (method === 'PUT') profile = { ...profile, ...body };
      data = profile;
    } else if (path === '/workspace/organization') data = { branch: 'Chi nhánh A', department: 'Da liễu', room: 'Phòng 1' };
    else if (path === '/auth/login') data = { token: 'ui-test-token' };
    else if (path.startsWith('/auth/')) data = {};
    else if (path === '/medical_records/all' || path.startsWith('/medical_records/patients/')) {
      let rows = records.filter(r => (!path.includes('/patients/') || r.patient_id === user.id) && (!url.searchParams.get('status') || url.searchParams.get('status')!.split(',').includes(r.status)) &&
        (!url.searchParams.get('keyword') || r.patient_name.includes(url.searchParams.get('keyword')!)));
      data = { items: rows, total: rows.length };
    } else if (/^\/medical_records\/\d+$/.test(path)) data = records.find(r => r.medical_record_id === Number(path.split('/').at(-1)));
    else if (path === '/medical_records' && method === 'POST') data = records[0];
    else if (path.endsWith('/form')) data = { template, answers, editable: actor === 'doctor' };
    else if (path.endsWith('/answers')) {
      if (method === 'PUT') answers = body.answers.map((answer: any, index: number) => ({ ...answer, answer_id: index + 1 }));
      data = method === 'GET' ? answers : { answers };
    }
    else if (path.endsWith('/clinical')) data = { visits, prescriptions: [], labs: [] };
    else if (path.endsWith('/lab-requests')) data = [];
    else if (method !== 'GET' && (path.endsWith('/examination') || path.endsWith('/visits') || path.endsWith('/complete'))) {
      visits = [{ ...visits[0], summary: body.examination }]; data = { visit_id: 7 };
    } else if (path === '/workspace/patients/page') data = { items: [{ id: 12, full_name: 'Lê Chi', phone: '0900000002', gender: 'female', birth_year: 1990 }], has_next: false };
    else if (path === '/workspace/patients/filter-options') data = { provinces: ['Hà Nội', 'Đà Nẵng'] };
    else if (path === '/workspace/patients/12') data = { id: 12, full_name: 'Lê Chi', phone: '0900000002', gender: 'female' };
    else if (path.startsWith('/workspace/patients/12')) data = [];
    else if (path === '/roles') data = [{ id: 1, name: 'bac_si' }, { id: 2, name: 'admin' }];
    else if (path.startsWith('/admin/users')) data = method === 'GET' ? { items: [{ user_id: 1, ...user, role_id: 2 }], total: 1 } : {};
    else if (['/branches', '/departments', '/rooms', '/permissions'].includes(path)) data = [];
    else if (path === '/notifications') data = { items: [{ id: 1, title: 'Kết quả xét nghiệm', record_id: 32, created_at: '2026-12-01' }], unread: 1, has_next: false };
    else if (path.startsWith('/notifications/')) data = {};
    else if (path === '/uas7-scores/eligibility') data = { eligible: true, medical_record_id: 32 };
    else if (path.startsWith('/uas7-scores/patient/')) data = scores;
    else if (path.startsWith('/uas7-scores/week/')) {
      const end = url.searchParams.get('start_date') ?? today;
      data = { start_date: end, end_date: end, completed_days: scores.length, week_score: scores.reduce((v, row) => v + Number(row.uas7), 0), severity_label: '', items: scores };
    } else if (path === '/uas7-scores' && method === 'POST') {
      data = { ...body, id: 1, uas7: Number(body.hss7) + Number(body.iss7), editable: true }; scores.push(data);
    } else if (path.startsWith('/image-attachments') || path.startsWith('/lesion-episodes')) data = [];
    else if (path.startsWith('/templates/all')) data = [template];
    else if (path.startsWith('/templates')) data = template;
    else return route.fulfill({ status: 404, json: { code: '9999', message: 'Unmocked UI API: ' + path } });
    await route.fulfill({ json: { code: '1000', data } });
  });
  return { calls };
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}

test('record pagination jumps directly to a selected page', async ({ page }) => {
  await workspace(page, 'doctor');
  await page.route('**/api/v1/medical_records/all?**', async route => {
    await route.fulfill({ json: { code: '1000', data: { items: [], total: 45 } } });
  });
  await page.goto('/records');
  const jump = page.getByRole('spinbutton', { name: 'Chọn số trang' });
  await expect(jump).toBeVisible();
  await jump.fill('3');
  await page.getByRole('button', { name: 'Đi đến' }).click();
  await expect(jump).toHaveValue('3');
  await jump.fill('0');
  await expect(page.getByRole('button', { name: 'Đi đến' })).toBeDisabled();
});
async function separated(page: Page, above: string, below: string, minimum = 16) {
  const a = await page.locator(above).boundingBox(), b = await page.locator(below).boundingBox();
  expect(a).not.toBeNull(); expect(b).not.toBeNull();
  expect(b!.y - a!.y - a!.height).toBeGreaterThanOrEqual(minimum);
}

test('profile sections stay separated; saving a name preserves gender', async ({ page }) => {
  const { calls } = await workspace(page);
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'Liên hệ và thông tin cá nhân' })).toBeVisible();
  await separated(page, '.java-profile-layout', '.java-settings-grid');
  const form = page.locator('.java-settings-grid form').first();
  await expect(form.getByLabel('Giới tính')).toHaveValue('other');
  await form.getByLabel('Họ và tên').fill('Tên đã cập nhật');
  await form.getByRole('button', { name: 'Lưu thông tin' }).click();
  await expect(page.getByRole('status')).toHaveText('Đã cập nhật thông tin.');
  expect(calls.find(c => c.path === '/profile' && c.method === 'PUT')?.body.gender).toBe('other');
  await expect(page.locator('.java-profile-identity h2')).toHaveText('Tên đã cập nhật');
  await form.getByLabel('Họ và tên').fill('Tên đang sửa');
  await expect(page.getByText('Đã cập nhật thông tin.', { exact: true })).not.toBeVisible();
});

test('record filters apply explicitly, cancel drafts, and keep spacing on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { calls } = await workspace(page);
  await page.goto('/records');
  await expect(page.getByRole('heading', { name: 'Danh sách bệnh án' })).toBeVisible();
  await separated(page, '.java-record-controls', '.java-record-grid');
  await page.getByRole('button', { name: 'Bộ lọc', exact: true }).click();
  await page.getByRole('button', { name: 'Chờ tiếp nhận', exact: true }).click();
  await page.getByRole('button', { name: 'Đóng', exact: true }).click();
  expect(calls.filter(c => c.path.includes('status=pending') && !c.path.includes('limit=1'))).toHaveLength(0);
  await page.getByRole('button', { name: 'Bộ lọc', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Chờ tiếp nhận', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Chờ tiếp nhận', exact: true }).click();
  await page.getByRole('button', { name: 'Áp dụng bộ lọc' }).click();
  await expect(page.locator('.java-record-list button')).toHaveCount(1);
  await expect(page.locator('.java-record-list button')).toContainText('Nguyễn Văn An');
  await noOverflow(page);
  await page.screenshot({ path: 'test-results/ui-review/records-final-390.png', fullPage: true });
});

test('profile and administration fit narrow screens with inset select arrows', async ({ page }) => {
  await workspace(page);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/profile');
    await expect(page.locator('.java-settings-grid select')).toBeVisible();
    await separated(page, '.java-profile-layout', '.java-settings-grid');
    await noOverflow(page);
  }
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Thêm mới', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Vai trò', exact: true })).toBeVisible();
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await noOverflow(page);
    const style = await page.getByRole('combobox', { name: 'Vai trò', exact: true }).evaluate(el => {
      const s = getComputedStyle(el); return { image: s.backgroundImage, padding: parseFloat(s.paddingRight), position: s.backgroundPosition };
    });
    expect(style.image).toContain('data:image/svg+xml');
    expect(style.padding).toBeGreaterThanOrEqual(40);
  }
});

test('clinical drafts survive tabs; failed saves keep input; successful saves open the visit', async ({ page }) => {
  const { calls } = await workspace(page, 'doctor');
  await page.goto('/records/32');
  await page.getByRole('textbox', { name: 'Nội dung khám lâm sàng', exact: true }).fill('Nội dung mới');
  await page.getByRole('button', { name: 'Đơn thuốc', exact: true }).click();
  await page.getByRole('button', { name: 'Khám lâm sàng', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Nội dung khám lâm sàng', exact: true })).toHaveValue('Nội dung mới');
  await page.route('**/api/v1/workspace/records/32/examination', route => route.fulfill({ status: 503, json: { code: '9999', message: 'Thử lại sau' } }), { times: 1 });
  await page.getByRole('button', { name: 'Lưu phiên khám', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Thử lại sau');
  await expect(page.getByRole('textbox', { name: 'Nội dung khám lâm sàng', exact: true })).toHaveValue('Nội dung mới');
  await page.getByRole('button', { name: 'Lưu phiên khám', exact: true }).click();
  await expect(page).toHaveURL(/\/records\/32\/visits\?visit=7$/);
  await expect(page.locator('.java-visit-notes')).toContainText('Nội dung mới');
  expect(calls.filter(c => c.method === 'PUT' && c.path.endsWith('/examination'))).toHaveLength(1);
});

test('signup mismatch stays on form; recovery returns to login; login normalizes phone', async ({ page }) => {
  const { calls } = await workspace(page, 'patient', false);
  await page.goto('/signup');
  await page.getByLabel('Họ và tên').fill('Lê Chi');
  await page.getByLabel('Số điện thoại').fill('0900000002');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Demo123!');
  await page.getByLabel('Nhập lại mật khẩu').fill('Wrong123!');
  await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('chưa khớp');
  expect(calls.filter(c => c.path === '/auth/signup')).toHaveLength(0);
  await page.goto('/');
  await page.getByRole('button', { name: 'Quên mật khẩu?' }).click();
  await expect(page).toHaveURL(/\/recovery$/);
  await page.getByRole('button', { name: 'Về đăng nhập', exact: true }).click();
  await page.getByLabel('Số điện thoại', { exact: true }).fill('+84 900 000 002');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Demo123!');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
  expect(calls.find(c => c.path === '/auth/login')?.body.phone).toBe('0900000002');
});

test('patients validate year filters and open selected patient', async ({ page }) => {
  await workspace(page, 'doctor');
  await page.goto('/patients');
  await page.getByRole('button', { name: 'Bộ lọc', exact: true }).click();
  await page.getByLabel('Từ năm').fill('2000');
  await page.getByLabel('Đến năm').fill('1990');
  await page.getByRole('button', { name: 'Áp dụng bộ lọc' }).click();
  await expect(page.getByRole('alert')).toContainText('Năm sinh bắt đầu');
  await page.getByLabel('Đến năm').fill('2010');
  await page.getByRole('button', { name: 'Áp dụng bộ lọc' }).click();
  await page.getByRole('button', { name: 'Hồ sơ Lê Chi' }).click();
  await expect(page).toHaveURL(/\/patients\/12$/);
  await expect(page.locator('.java-file-title h1')).toHaveText('Lê Chi');
});

test('UAS7 saves zero scores and refreshes history', async ({ page }) => {
  const { calls } = await workspace(page, 'patient');
  await page.goto('/uas7');
  await page.getByRole('group', { name: /Mức độ sẩn phù/ }).getByRole('radio', { name: /Không có/ }).check();
  await page.getByRole('group', { name: /Mức độ ngứa/ }).getByRole('radio', { name: /Không ngứa/ }).check();
  await page.getByRole('button', { name: 'Lưu điểm', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Lưu điểm đã sửa' })).toBeDisabled();
  await expect(page.getByRole('button', { name: /Sửa điểm ngày/ })).toBeVisible();
  expect(calls.find(c => c.path === '/uas7-scores' && c.method === 'POST')?.body.hss7).toBe('0');
});

test('creating a patient returns to the directory after viewing the new profile', async ({ page }) => {
  await workspace(page, 'doctor');
  await page.route('**/api/v1/workspace/patients', route => route.fulfill({ json: { code: '1000', data: { id: 12 } } }));
  await page.goto('/patients');
  await page.getByRole('button', { name: 'Tạo bệnh nhân', exact: true }).click();
  await page.locator('input[name="full_name"]').fill('Lê Chi');
  await page.locator('input[name="phone"]').fill('0900000002');
  await page.locator('input[name="password"]').fill('Demo123!');
  await page.getByRole('button', { name: 'Lưu hồ sơ bệnh nhân', exact: true }).click();
  await expect(page).toHaveURL(/\/patients\/12$/);
  await page.getByRole('button', { name: 'Danh sách bệnh nhân', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Danh sách bệnh nhân', exact: true })).toBeVisible();
  await expect(page.locator('input[name="password"]')).toHaveCount(0);
});

test('record creation can be cancelled when templates fail to load', async ({ page }) => {
  await workspace(page, 'patient');
  await page.route('**/api/v1/templates/all?*', route => route.fulfill({ status: 503, json: { code: '9999', message: 'Không tải được mẫu' } }));
  await page.goto('/records');
  await page.getByRole('button', { name: 'Tạo bệnh án', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Không tải được mẫu');
  await page.getByRole('button', { name: 'Hủy', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tạo bệnh án', exact: true })).not.toBeVisible();
});

test('profile prevents editing and duplicate submissions while saving', async ({ page }) => {
  await workspace(page);
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let writes = 0;
  await page.route('**/api/v1/profile', async route => {
    if (route.request().method() !== 'PUT') return route.fallback();
    writes++;
    await pending;
    await route.fulfill({ json: { code: '1000', data: {} } });
  });
  await page.goto('/profile');
  const form = page.locator('.java-settings-grid form').first();
  await form.getByLabel('Họ và tên').fill('Tên đang lưu');
  await form.getByRole('button', { name: 'Lưu thông tin' }).click();
  await expect(form.getByLabel('Họ và tên')).toBeDisabled();
  await form.evaluate(el => { el.requestSubmit(); el.requestSubmit(); });
  release();
  await expect(page.getByText('Đã cập nhật thông tin.', { exact: true })).toBeVisible();
  expect(writes).toBe(1);
});

test('notification opens linked lab results; expired session returns to login', async ({ page }) => {
  const { calls } = await workspace(page);
  await page.goto('/notifications');
  await page.getByRole('button', { name: 'Mở xét nghiệm' }).click();
  await expect(page).toHaveURL(/\/records\/32\/labs$/);
  expect(calls.some(c => c.path === '/notifications/1/read' && c.method === 'PATCH')).toBe(true);
  await page.route('**/api/v1/profile', route => route.fulfill({ status: 401, json: { code: '3002', message: 'Hết phiên' } }));
  await page.getByRole('link', { name: 'Thông tin cá nhân', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Đăng nhập', exact: true })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('drmayday.token'))).toBeNull();
});

test('header bell shows the unread count and opens the linked record from its popover', async ({ page }) => {
  const { calls } = await workspace(page);
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Thông báo, 1 chưa đọc' }).click();
  const panel = page.getByRole('dialog', { name: 'Thông báo gần đây' });
  await panel.getByRole('button', { name: /Kết quả xét nghiệm/ }).click();
  await expect(page).toHaveURL(/\/records\/32\/labs$/);
  await expect(panel).toBeHidden();
  expect(calls.some(c => c.path === '/notifications/1/read' && c.method === 'PATCH')).toBe(true);
});

test('doctors switch queues and step between records from the keyboard', async ({ page }) => {
  await workspace(page, 'doctor');
  await page.goto('/records/32');
  await expect(page.getByRole('group', { name: 'Hàng chờ' }).getByRole('button', { name: /Chờ tiếp nhận\s*1/ })).toBeVisible();
  await page.keyboard.press('j');
  await expect(page).toHaveURL(/\/records\/33$/);
  await page.getByRole('button', { name: 'Bệnh án trước' }).click();
  await expect(page).toHaveURL(/\/records\/32$/);
  await page.getByRole('group', { name: 'Hàng chờ' }).getByRole('button', { name: /Chờ tiếp nhận/ }).click();
  await expect(page.locator('.java-record-list button')).toHaveCount(1);
});

test('prescription lines can be added and removed individually', async ({ page }) => {
  await workspace(page, 'doctor');
  await page.goto('/records/32/prescriptions');
  const names = page.getByRole('combobox', { name: 'Tên thuốc' });
  await expect(names).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Bỏ thuốc 1' })).toBeDisabled();
  await page.getByRole('button', { name: 'Thêm thuốc' }).click();
  await page.getByRole('button', { name: 'Thêm thuốc' }).click();
  await names.nth(0).fill('A'); await names.nth(1).fill('B'); await names.nth(2).fill('C');
  await page.getByRole('button', { name: 'Bỏ thuốc 2' }).click();
  await expect(names).toHaveCount(2);
  await expect(names.nth(0)).toHaveValue('A');
  await expect(names.nth(1)).toHaveValue('C');
});

test('main modules and clinical tabs have no horizontal overflow on mobile and desktop', async ({ page }) => {
  test.setTimeout(90_000);
  await workspace(page, 'doctor');
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/patients', '/patients/12', '/profile', '/notifications', '/records/32']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await expect(page.locator('.state .spin')).toHaveCount(0);
      await noOverflow(page);
      const gaps = await page.locator('.java-page:visible').evaluateAll(pages => pages.flatMap(root => {
        const boxes = Array.from(root.children).filter(el => el.getClientRects().length).map(el => el.getBoundingClientRect());
        return boxes.slice(1).map((box, index) => box.top - boxes[index].bottom);
      }));
      for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(19);
    }
    for (const name of ['Phiếu khám', 'Lịch sử phiên khám', 'Đơn thuốc', 'Xét nghiệm', 'Ảnh hồ sơ']) {
      await page.getByRole('button', { name, exact: true }).click();
      await expect(page.locator('.state .spin')).toHaveCount(0);
      await noOverflow(page);
    }
  }
  await page.goto('/profile');
  await page.screenshot({ path: 'test-results/ui-review/profile-final-1440.png', fullPage: true });
});

test('patients create a template record; the doctor fills conditional required questions', async ({ page }) => {
  const { calls } = await workspace(page, 'patient');
  await page.goto('/records');
  await page.getByRole('button', { name: 'Tạo bệnh án', exact: true }).click();
  await page.getByRole('combobox', { name: 'Loại bệnh án', exact: true }).selectOption('TUY_CHINH');
  await page.getByRole('combobox', { name: 'Mẫu bệnh án', exact: true }).selectOption('TMPL_UI_TEST');
  await page.locator('.java-record-creation').getByRole('button', { name: 'Tạo bệnh án', exact: true }).click();
  await expect(page).toHaveURL(/\/records\/32$/);
  expect(calls.find(c => c.method === 'POST' && c.path === '/medical_records')?.body).toEqual({ template_id: 'TMPL_UI_TEST' });
});

test('the assigned doctor validates conditional required questions in the template form', async ({ page }) => {
  const { calls } = await workspace(page, 'doctor');
  await page.goto('/records/32/answers');
  const question = page.getByRole('combobox', { name: 'Có sẩn phù không? *', exact: true });
  await expect(page.getByRole('textbox', { name: 'Mô tả sẩn phù *', exact: true })).toHaveCount(0);
  await question.selectOption('201');
  await page.getByRole('button', { name: 'Lưu phần này' }).click();
  expect(calls.filter(c => c.method === 'PUT' && c.path.endsWith('/answers'))).toHaveLength(0);
  await page.getByRole('textbox', { name: 'Mô tả sẩn phù *', exact: true }).fill('Sẩn ở cánh tay');
  await page.getByRole('button', { name: 'Lưu phần này' }).click();
  await expect(page.getByText('Đã lưu câu trả lời.', { exact: true })).toBeVisible();
  expect(calls.find(c => c.method === 'PUT' && c.path.endsWith('/answers'))?.body.answers).toHaveLength(2);
  await expect(page.getByRole('button', { name: 'Lưu phần này' })).toBeDisabled();
});

test('attachment size errors preserve the selected file and permit correction', async ({ page }) => {
  const { calls } = await workspace(page, 'doctor');
  await page.goto('/records/32/attachments');
  const file = page.locator('input[type="file"]');
  await file.setInputFiles({ name: 'too-large.png', mimeType: 'image/png', buffer: Buffer.alloc(5 * 1024 * 1024) });
  await page.getByRole('button', { name: 'Tải 1 ảnh', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('4 MB');
  expect(calls.filter(c => c.method === 'POST' && c.path.includes('upload'))).toHaveLength(0);
  await expect(page.getByText('too-large.png', { exact: true })).toBeVisible();
  await file.setInputFiles([]);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tải ảnh lên', exact: true })).toBeDisabled();
});

test('an administration detail error still provides a close action', async ({ page }) => {
  await workspace(page);
  await page.route('**/api/v1/admin/users/1', route => route.fulfill({ status: 503, json: { code: '9999', message: 'Không tải được tài khoản' } }));
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Nguyễn Thị Minh Anh', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Không tải được tài khoản');
  await page.getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Không mở được mục chỉnh sửa', exact: true })).not.toBeVisible();
});

test('recovery navigation stays usable during the login entrance animation', async ({ page }) => {
  await workspace(page, 'patient', false);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Quên mật khẩu?', exact: true }).waitFor();
  await page.evaluate(async () => {
    document.documentElement.classList.add('m-enter');
    document.documentElement.classList.remove('m-enter-done');
    document.querySelector('.hero')?.classList.remove('is-entered', 'is-entering', 'is-still');
    const path = new URL('/taste/motion/motion.js', location.origin).href;
    const motion = await import(/* @vite-ignore */ path);
    motion.init();
  });
  await expect(page.locator('.hero')).toHaveClass(/is-entering/);
  await page.getByRole('button', { name: 'Quên mật khẩu?', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Quên mật khẩu', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Về đăng nhập', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Đăng nhập', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
