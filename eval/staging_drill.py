"""Disposable loopback-only PostgreSQL and Redis rehearsal. No project volumes or LLM calls."""
import asyncio
import os
import secrets
import subprocess
import time
import uuid
from contextlib import ExitStack
from unittest.mock import patch


def docker(*args, data=None):
    return subprocess.run(["docker", *args], input=data, stdout=subprocess.PIPE, check=True).stdout


def service(stack, image, port, *env):
    cid = docker("run", "--rm", "-d", "-p", f"127.0.0.1::{port}", *env, image).decode().strip()
    stack.callback(docker, "stop", "-t", "2", cid)
    address = docker("port", cid, str(port)).decode().strip()
    return cid, address


def check_api(pg):
    from sqlalchemy.exc import IntegrityError
    from fastapi.testclient import TestClient
    from starlette.websockets import WebSocketDisconnect
    from backend.app.core.config import settings
    from backend.app.main import app
    from backend.app.api.routes import _RUNS_MEM_STORE
    from backend.app.worker import _transition, stop_run
    with patch("backend.app.api.routes.dispatch_run"), TestClient(app, base_url="https://testserver") as client:
        accounts = []
        for label in ("first", "second"):
            client.cookies.clear()
            credentials = {"email": label + "@example.org", "password": secrets.token_urlsafe(24)}
            response = client.post("/api/v1/auth/register", json=credentials)
            assert response.status_code == 201, response.status_code
            cookie = response.headers["set-cookie"].lower()
            assert all(flag in cookie for flag in ("secure", "httponly", "samesite=lax"))
            assert client.post("/api/v1/auth/logout", headers={"Origin": "https://other.invalid"}).status_code == 403
            client.post("/api/v1/auth/logout").raise_for_status()
            assert client.get("/api/v1/auth/me").status_code == 401
            response = client.post("/api/v1/auth/login", json=credentials)
            response.raise_for_status()
            accounts.append({"Authorization": "Bearer " + response.json()["access_token"]})
        client.cookies.clear()
        url = "/api/v1/runs"
        owner, other = accounts
        created = client.post(url, headers=owner, json={"idea": "Disposable staging fixture"})
        created.raise_for_status()
        key = created.json()["run_id"]
        target = url + "/" + key
        _RUNS_MEM_STORE.pop(key, None)
        assert client.get(target, headers=owner).status_code == 200
        assert not client.get(url, headers=other).json()
        for path in ("", "/pending", "/debate", "/export?format=md"):
            assert client.get(target + path, headers=other).status_code == 403, path
        for path in ("/cancel", "/resume", "/retry", "/rerun"):
            assert client.post(target + path, headers=other, json={}).status_code == 403, path

        allowed = settings.CORS_ORIGINS[0]
        for origin, user in ((allowed, other), ("https://other.invalid", owner)):
            try:
                with client.websocket_connect("/ws/runs/" + key, headers={**user, "origin": origin}):
                    raise AssertionError("Unauthorized socket accepted")
            except WebSocketDisconnect as error:
                assert error.code in (4003, 4403)
        with client.websocket_connect("/ws/runs/" + key, headers={**owner, "origin": allowed}) as stream:
            stream.send_text("ping")
            assert stream.receive_json()["status"] == "queued"

        # Force the second write of a claim to fail after the status UPDATE.
        def execute(sql):
            docker("exec", pg, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-c", sql)

        execute("ALTER TABLE run_leases ADD CONSTRAINT drill_fault CHECK (false)")
        try:
            client.portal.call(_transition, key, ("queued",), "running")
            raise AssertionError("Lease write unexpectedly succeeded")
        except IntegrityError as error:
            assert "drill_fault" in str(error)
        finally:
            execute("ALTER TABLE run_leases DROP CONSTRAINT drill_fault")
        _RUNS_MEM_STORE.pop(key, None)
        assert client.get(target, headers=owner).json()["status"] == "queued"
        print("Rejected lease write rolled back the run status")

        async def race():
            return await asyncio.gather(*(_transition(key, ("queued",), "running") for _ in range(4)))

        assert sum(client.portal.call(race)) == 1
        assert client.portal.call(stop_run, key)
        assert client.get(target, headers=owner).json()["status"] == "cancelled"
        print("Two-account isolation, four simultaneous SQL claims and cancellation passed")
        return key


def main():
    from alembic import command
    from alembic.config import Config
    import redis
    with ExitStack() as stack:
        password = secrets.token_hex(18)
        pg, address = service(stack, "pgvector/pgvector:pg16", 5432, "-e", "POSTGRES_PASSWORD=" + password)
        redis_stack = stack.enter_context(ExitStack())
        cache, endpoint = service(redis_stack, "redis:7-alpine", 6379)
        url = f"postgres:{password}@{address}/postgres"
        os.environ.update(DATABASE_URL="postgresql+asyncpg://" + url, DATABASE_SYNC_URL="postgresql+psycopg2://" + url,
                          REDIS_URL=f"redis://{endpoint}/0", JWT_SECRET=secrets.token_hex(32),
                          ENVIRONMENT="production", TESTING="false", DEBUG="false", API_KEY="")
        for _ in range(60):
            if subprocess.run(["docker", "exec", pg, "pg_isready", "-U", "postgres", "-h", "127.0.0.1"],
                              stdout=subprocess.DEVNULL).returncode == 0:
                break
            time.sleep(1)
        cfg = Config("backend/alembic.ini")
        command.upgrade(cfg, "head")
        key = check_api(pg)
        dump = docker("exec", pg, "pg_dump", "-U", "postgres", "-Fc", "postgres")
        docker("exec", pg, "createdb", "-U", "postgres", "restored")
        docker("exec", "-i", pg, "pg_restore", "-U", "postgres", "--exit-on-error", "-d", "restored", data=dump)
        sql = f"SELECT status FROM runs WHERE id='{uuid.UUID(key)}'"
        assert docker("exec", pg, "psql", "-U", "postgres", "-d", "restored", "-Atc", sql).strip() == b"cancelled"
        command.downgrade(cfg, "002_expand_run_status")
        command.upgrade(cfg, "head")
        assert docker("exec", pg, "psql", "-U", "postgres", "-Atc", sql).strip() == b"cancelled"
        print("PostgreSQL 16 upgrade, independent restore and migration round trip passed")
        from backend.app.tools import search
        tool = search.WebSearchTool()
        payload = [{"url": "https://example.org/report"}]
        asyncio.run(tool._save_to_cache("fixture", payload))
        search._IN_MEMORY_CACHE.clear()
        assert asyncio.run(tool._get_from_cache("fixture")) == payload
        assert 0 < redis.Redis.from_url(os.environ["REDIS_URL"]).ttl("search:fixture") <= 86400
        docker("exec", cache, "redis-cli", "CONFIG", "SET", "requirepass", secrets.token_hex(18))
        asyncio.run(tool._save_to_cache("fallback", payload))
        assert asyncio.run(tool._get_from_cache("fallback")) == payload
        redis_stack.close()
        search._IN_MEMORY_CACHE.clear()
        assert not asyncio.run(tool._get_from_cache("fixture"))
        asyncio.run(tool._save_to_cache("outage", payload))
        assert asyncio.run(tool._get_from_cache("outage")) == payload
        print("Redis 7 read, expiry, authentication failure and stopped container fallback passed")


if __name__ == "__main__":
    main()
