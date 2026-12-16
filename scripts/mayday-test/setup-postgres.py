"""Render the existing Hibernate-validated schema as PostgreSQL SQL for a fresh test database."""
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
schema = (root / "src/test/resources/schema.sql").read_text(encoding="utf-8")
schema = re.sub(r"(?m)^MERGE INTO ([^\n]+?) KEY\([a-z_]+\) VALUES$", r"INSERT INTO \1 VALUES", schema)
schema = schema.replace("    payload TEXT NOT NULL", "    payload JSONB NOT NULL")
schema = re.sub(r"(?m)^INSERT INTO drmayday_templates SELECT '1', [\s\S]*?WHERE NOT EXISTS \(SELECT 1 FROM drmayday_templates WHERE code_template='1'\);\n", "", schema)
if "MERGE INTO" in schema:
    sys.exit("Unrecognized seed syntax in the test schema.")
print("BEGIN;")
print(schema)
print("SELECT setval(pg_get_serial_sequence('vaitro','ma_vai_tro'), (SELECT max(ma_vai_tro) FROM vaitro));")
print("SELECT setval(pg_get_serial_sequence('cauhoisangloc','ma_cau_hoi_sang_loc'), (SELECT max(ma_cau_hoi_sang_loc) FROM cauhoisangloc));")
print((root / "src/main/resources/schema-local.sql").read_text(encoding="utf-8"))
print(Path(__file__).with_name("postgres.sql").read_text(encoding="utf-8"))
print("COMMIT;")
