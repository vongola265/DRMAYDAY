ALTER TABLE IF EXISTS chitietdonthuoc ADD COLUMN IF NOT EXISTS tan_suat varchar(100);
ALTER TABLE drmayday_lab_requests ADD COLUMN IF NOT EXISTS group_id bigint REFERENCES drmayday_lab_requests(id) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS drmayday_endpoint_permissions (
    method varchar(10) NOT NULL,
    path_pattern varchar(250) NOT NULL,
    permission_id bigint NOT NULL REFERENCES quyenhan(ma_quyen_han) ON DELETE CASCADE,
    PRIMARY KEY (method, path_pattern)
);

ALTER TABLE drmayday_endpoint_permissions ENABLE ROW LEVEL SECURITY;

DO $permissions$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
        REVOKE ALL ON drmayday_endpoint_permissions FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
        REVOKE ALL ON drmayday_endpoint_permissions FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='drmayday_java_live') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON drmayday_endpoint_permissions TO drmayday_java_live;
        IF NOT EXISTS (SELECT 1 FROM pg_policies
                       WHERE schemaname=current_schema() AND tablename='drmayday_endpoint_permissions'
                         AND policyname='java_endpoint_permissions') THEN
            CREATE POLICY java_endpoint_permissions ON drmayday_endpoint_permissions TO drmayday_java_live
                USING (true) WITH CHECK (true);
        END IF;
    END IF;
END
$permissions$;

REVOKE ALL ON drmayday_endpoint_permissions FROM PUBLIC;
