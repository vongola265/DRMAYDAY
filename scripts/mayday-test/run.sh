#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
    printf 'Usage: %s /path/to/mayday-test [Jest arguments...]\n' "$0" >&2
    exit 2
fi

root="$(cd "$(dirname "$0")/../.." && pwd)"
suite="$(cd "$1" && pwd)"
shift
test -f "$suite/jest.config.js"
log_dir="$(mktemp -d "${TMPDIR:-/tmp}/drmayday-mayday-test.XXXXXX")"
db_name="drmayday_test_$(date +%s)$$"
pg_port="${MAYDAY_TEST_PG_PORT:-5432}"
http_port="${MAYDAY_TEST_HTTP_PORT:-38538}"
export PGUSER="${PGUSER:-$(id -un)}"
server_pid=''
created_db=false

cleanup() {
    if [[ -n "$server_pid" ]]; then
        kill "$server_pid" 2>/dev/null || true
        wait "$server_pid" 2>/dev/null || true
    fi
    if [[ "$created_db" == true ]]; then
        dropdb --host=127.0.0.1 --port="$pg_port" --if-exists "$db_name"
    fi
    printf 'Jest and server logs: %s\n' "$log_dir"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [[ ! -x "$suite/node_modules/.bin/jest" ]]; then
    npm --prefix "$suite" ci
fi
(cd "$root" && sh mvnw -B -DskipTests package) > "$log_dir/build.log" 2>&1 || {
    tail -25 "$log_dir/build.log" >&2
    exit 1
}
cp "$root/target/medical-system-0.0.1-SNAPSHOT.jar" "$log_dir/backend.jar"

createdb --host=127.0.0.1 --port="$pg_port" "$db_name"
created_db=true
for sql in database/shared-schema/schema.sql database/shared-schema/seed-catalogs.sql scripts/mayday-test/postgres.sql; do
    psql -Xq --host=127.0.0.1 --port="$pg_port" --set=ON_ERROR_STOP=1 --dbname="$db_name" -f "$root/$sql" >> "$log_dir/schema.log"
done
mkdir -p "$log_dir/uploads"
export MAYDAY_STORAGE_PATH="$log_dir/uploads" MAYDAY_TEST_SERVER_LOG="$log_dir/server.log"

export MAYDAY_TEST_SIGNING_KEY="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(48).toString("hex"))')"
java_bin=java
if [[ -n "${JAVA_HOME:-}" ]]; then java_bin="$JAVA_HOME/bin/java"; fi
(
    cd "$log_dir"
    exec env SPRING_PROFILES_ACTIVE=test SERVER_ADDRESS=127.0.0.1 SERVER_PORT="$http_port" \
        SPRING_DATASOURCE_URL="jdbc:postgresql://127.0.0.1:$pg_port/$db_name" SPRING_DATASOURCE_USERNAME="$PGUSER" \
        SPRING_DATASOURCE_PASSWORD="${PGPASSWORD:-}" MAYDAY_JWT_SECRET="$MAYDAY_TEST_SIGNING_KEY" \
        "$java_bin" -jar "$log_dir/backend.jar"
) > "$log_dir/server.log" 2>&1 &
server_pid=$!

ready=false
for ((attempt=0; attempt<120; attempt++)); do
    if ! kill -0 "$server_pid" 2>/dev/null; then break; fi
    if [[ "$(curl --silent --max-time 1 --output /dev/null --write-out '%{http_code}' \
             "http://127.0.0.1:$http_port/api/profile")" == 401 ]]; then
        ready=true
        break
    fi
    sleep 0.25
done
if [[ "$ready" != true ]]; then
    printf 'The test server did not start. See %s/server.log\n' "$log_dir" >&2
    exit 1
fi

export MAYDAY_TEST_TARGET_NAME=drmayday-local
export MAYDAY_TEST_BASE_URL="http://127.0.0.1:$http_port"
export MAYDAY_TEST_CONFIRM_HOST=127.0.0.1
export MAYDAY_TEST_ENV=1 MAYDAY_TEST_DB=1 MAYDAY_TEST_DB_NAME="$db_name" MAYDAY_TEST_PG_PORT="$pg_port"
cp "$root/scripts/mayday-test/adapter.cjs" "$log_dir/adapter.cjs"
export MAYDAY_TEST_ADAPTER="$log_dir/adapter.cjs"
result=0
npm --prefix "$suite" test -- --json --outputFile="$log_dir/results.json" "$@" > "$log_dir/jest.log" 2>&1 || result=$?
tail -12 "$log_dir/jest.log"
exit "$result"
