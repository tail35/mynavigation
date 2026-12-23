#!/usr/bin/env python3
"""SaaS 个人导航 MVP 黑盒测试（HTTP 层，不依赖后端内部实现）。

覆盖：认证错误码、测试账号绕过验证码、全部 CRUD 端点、排序边界、
越权 40300、级联删除、统一响应信封、CORS 跨域放行规则、
最后停留面板的跨设备持久化（PUT /boards/active + GET /boards 恢复）。
测试账号与密码从项目根目录 secrets.env 读取（格式见 secrets.env.example）。
验证码发送/校验链路按要求不测。
"""
from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

BASE = "http://127.0.0.1:18080"
OUT_DIR = Path(__file__).resolve().parent


def load_secrets() -> dict[str, str]:
    """读取根目录 secrets.env（已 gitignore），避免真实账号入库。"""
    path = OUT_DIR.parent / "secrets.env"
    if not path.exists():
        raise SystemExit(f"缺少密钥文件 {path}，请参考 secrets.env.example 创建")
    data: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        data[key.strip()] = value.strip()
    return data


SECRETS = load_secrets()
PHONE = SECRETS["TEST_PHONE"]
EMAIL = SECRETS["TEST_EMAIL"]
PHONE_EMAIL = SECRETS["TEST_PHONE_EMAIL"]  # 手机号注册强制配套的测试邮箱
PASSWORD = SECRETS["TEST_PASSWORD"]


def sanitize(text: str) -> str:
    """报告脱敏：真实账号/密码只留在 secrets.env，不写入入库的报告。"""
    for secret, label in (
        (PHONE, "<TEST_PHONE>"),
        (EMAIL, "<TEST_EMAIL>"),
        (PHONE_EMAIL, "<TEST_PHONE_EMAIL>"),
        (PASSWORD, "<TEST_PASSWORD>"),
    ):
        if secret:
            text = text.replace(secret, label)
    return text


results: list[dict] = []


def call(method: str, path: str, body: dict | None = None, token: str | None = None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8")
        try:
            return exc.code, json.loads(raw)
        except json.JSONDecodeError:
            return exc.code, {"raw": raw}


def raw_headers(
    method: str,
    path: str,
    origin: str | None = None,
    extra: dict | None = None,
    token: str | None = None,
):
    """发出请求并返回 (HTTP 状态, 响应头字典)，用于校验 CORS 响应头。"""
    headers = {"Content-Type": "application/json"}
    if origin:
        headers["Origin"] = origin
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if extra:
        headers.update(extra)
    req = urllib.request.Request(BASE + path, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, {k.lower(): v for k, v in resp.headers.items()}
    except urllib.error.HTTPError as exc:
        return exc.code, {k.lower(): v for k, v in exc.headers.items()}


def check(name: str, ok: bool, detail: str = "") -> None:
    results.append({"name": name, "status": "PASS" if ok else "FAIL", "detail": detail})
    print(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f" — {detail}" if detail else ""))


def expect_code(name: str, got: tuple, expected_http: int, expected_code: int):
    status, payload = got
    ok = status == expected_http and payload.get("code") == expected_code
    check(name, ok, f"HTTP {status}, code={payload.get('code')}, message={payload.get('message')}")
    return payload


def ensure_account(account: str) -> str:
    """登录；若账号不存在则用测试白名单注册（绕过验证码）。
    新契约：邮箱必填 + 手机号选填；手机号测试账号注册时配套专用测试邮箱。"""
    status, payload = call("POST", "/api/auth/login/password", {"account": account, "password": PASSWORD})
    if status == 200 and payload.get("code") == 0:
        return payload["data"]["token"]
    if account == PHONE:
        body = {"email": PHONE_EMAIL, "phone": PHONE, "password": PASSWORD, "code": "000000"}
    elif account == EMAIL:
        body = {"email": EMAIL, "phone": None, "password": PASSWORD, "code": "000000"}
    else:
        body = {"email": account, "phone": None, "password": PASSWORD, "code": "000000"}
    status, payload = call("POST", "/api/auth/register", body)
    if status == 200 and payload.get("code") == 0:
        return payload["data"]["token"]
    raise RuntimeError(f"无法准备测试账号 {account}: {payload}")


def main() -> int:
    stamp = str(int(time.time()))
    started = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    # 1. 未鉴权
    expect_code("未带 token 访问 /api/boards 返回 40100", call("GET", "/api/boards"), 401, 40100)
    expect_code("非法 token 返回 40100", call("GET", "/api/boards", token="bad.token.here"), 401, 40100)

    # 2. 参数校验
    expect_code("非法账号格式返回 40001", call("POST", "/api/auth/login/password", {"account": "abc", "password": PASSWORD}), 400, 40001)
    expect_code("密码错误返回 40003（邮箱账号）", call("POST", "/api/auth/login/password", {"account": EMAIL, "password": "wrong-password"}), 400, 40003)

    # 3. 测试账号绕过验证码（注册/登录只验证密码）
    token_a = ensure_account(PHONE)
    check("手机号测试账号免验证码注册/登录成功", bool(token_a))
    token_b = ensure_account(EMAIL)
    check("邮箱测试账号免验证码注册/登录成功", bool(token_b))

    # 3b. 手机号免密码登录（账号来自 secrets.env）；其他账号空密码仍拒绝
    status, payload = call("POST", "/api/auth/login/password", {"account": PHONE, "password": ""})
    check("手机号免密码登录成功（空密码）", status == 200 and payload.get("code") == 0 and bool(payload.get("data", {}).get("token")), str(payload)[:120])
    expect_code("邮箱空密码登录仍被拒绝", call("POST", "/api/auth/login/password", {"account": EMAIL, "password": ""}), 400, 40003)

    status, payload = call("GET", "/api/auth/me", token=token_a)
    check("GET /api/auth/me 返回当前用户", status == 200 and payload.get("data", {}).get("user", {}).get("phone") == PHONE, str(payload)[:120])

    # 3c. 新注册契约：邮箱必填、手机号选填、号段校验、双字段查重、验证码只发邮箱
    stamp_reg = str(int(time.time()))[-6:]
    # 测试域 @test.navhub.local 绕过验证码，专注验证注册规则本身
    reg_email = f"reg-{stamp_reg}@test.navhub.local"
    # 邮箱注册不带手机号（选填）
    expect_code(
        "邮箱注册不带手机号成功（手机号选填）",
        call("POST", "/api/auth/register", {"email": reg_email, "phone": "", "password": PASSWORD, "code": "000000"}),
        200, 0,
    )
    reg_email_2 = f"reg2-{stamp_reg}@test.navhub.local"
    # 邮箱注册带合法手机号（用随机号段内号码避免与已有账号冲突）
    # 号段正则要求 13[3-9]，第三位限定在 3-9 避免随机到 130/131/132 偶发失败
    reg_phone = f"13{3 + (int(stamp_reg) % 7)}{stamp_reg[1:]}1234"[:11]
    expect_code(
        "邮箱注册带合法手机号成功",
        call("POST", "/api/auth/register", {"email": reg_email_2, "phone": reg_phone, "password": PASSWORD, "code": "000000"}),
        200, 0,
    )
    # 邮箱格式非法 → 40008
    expect_code(
        "邮箱格式非法返回 40008",
        call("POST", "/api/auth/register", {"email": "not-an-email", "phone": None, "password": PASSWORD, "code": "000000"}),
        400, 40008,
    )
    # 手机号格式非法 → 40007
    expect_code(
        "手机号号段非法返回 40007",
        call("POST", "/api/auth/register", {"email": f"bad-{stamp_reg}@test.navhub.local", "phone": "12345678901", "password": PASSWORD, "code": "000000"}),
        400, 40007,
    )
    # 邮箱重复 → 40004
    expect_code(
        "邮箱重复注册返回 40004",
        call("POST", "/api/auth/register", {"email": reg_email, "phone": None, "password": PASSWORD, "code": "000000"}),
        409, 40004,
    )
    # 手机号重复 → 40004
    expect_code(
        "手机号重复注册返回 40004",
        call("POST", "/api/auth/register", {"email": f"dup-{stamp_reg}@test.navhub.local", "phone": reg_phone, "password": PASSWORD, "code": "000000"}),
        409, 40004,
    )
    # 验证码只发邮箱：发码接口传手机号被拒 40008
    expect_code(
        "发码接口拒绝手机号目标返回 40008",
        call("POST", "/api/auth/code/send", {"email": PHONE, "purpose": "register"}),
        400, 40008,
    )

    # 4. 面板 CRUD
    board_a_name = f"黑盒面板A-{stamp}"
    board_b_name = f"黑盒面板B-{stamp}"
    status, payload = call("POST", "/api/boards", {"name": board_a_name}, token_a)
    check("POST /api/boards 创建面板", status == 200 and payload["code"] == 0, str(payload)[:120])
    board_a = payload["data"]["board"]["id"]
    status, payload = call("POST", "/api/boards", {"name": board_b_name}, token_a)
    board_b = payload["data"]["board"]["id"]
    check("POST /api/boards 创建第二个面板", status == 200 and payload["code"] == 0)

    status, payload = call("GET", "/api/boards", token=token_a)
    names = [b["name"] for b in payload["data"]["boards"]]
    check("GET /api/boards 一次拉全且含新面板", board_a_name in names and board_b_name in names, f"共 {len(names)} 个面板")

    # 4b. 最后停留面板：跨设备持久化（服务端记住，换 token 登录仍恢复）
    # 用 3c 注册的全新账号做隔离测试，避免历史数据干扰
    status, payload = call("POST", "/api/auth/login/password", {"account": reg_email, "password": PASSWORD})
    token_c = payload["data"]["token"]
    status, payload = call("POST", "/api/boards", {"name": f"active-A-{stamp}"}, token_c)
    c_board_a = payload["data"]["board"]["id"]
    status, payload = call("POST", "/api/boards", {"name": f"active-B-{stamp}"}, token_c)
    c_board_b = payload["data"]["board"]["id"]

    status, payload = call("GET", "/api/boards", token=token_c)
    check("未设置最后面板时 active_board_id 为 null", status == 200 and payload["data"].get("active_board_id") is None, str(payload["data"].get("active_board_id")))

    expect_code("PUT /api/boards/active 设置最后面板", call("PUT", "/api/boards/active", {"board_id": c_board_b}, token_c), 200, 0)
    status, payload = call("GET", "/api/boards", token=token_c)
    check("GET /api/boards 返回服务端记住的面板", status == 200 and payload["data"].get("active_board_id") == c_board_b, f"active={payload['data'].get('active_board_id')}, expect={c_board_b}")

    # 模拟换设备：同一账号重新登录拿新 token，读到的仍是刚设置的面板
    status, payload = call("POST", "/api/auth/login/password", {"account": reg_email, "password": PASSWORD})
    token_c_new = payload["data"]["token"]
    status, payload = call("GET", "/api/boards", token=token_c_new)
    check("换设备重新登录后恢复到记住的面板", status == 200 and payload["data"].get("active_board_id") == c_board_b, f"active={payload['data'].get('active_board_id')}")

    # 越权：用户 B 不能把用户 C 的面板设为 active
    expect_code("设置他人面板为 active 返回 40300", call("PUT", "/api/boards/active", {"board_id": c_board_a}, token_b), 403, 40300)

    # 删掉当前 active 面板后，服务端引用被清空
    expect_code("删除当前 active 面板", call("DELETE", f"/api/boards/{c_board_b}", token=token_c), 200, 0)
    status, payload = call("GET", "/api/boards", token=token_c)
    check("删除 active 面板后引用被清空", status == 200 and (payload["data"].get("active_board_id") is None or payload["data"].get("active_board_id") in [b["id"] for b in payload["data"]["boards"]]), f"active={payload['data'].get('active_board_id')}")

    # 清理用户 C 的剩余面板
    call("DELETE", f"/api/boards/{c_board_a}", token=token_c)

    renamed = f"{board_a_name}-renamed"
    status, payload = call("PATCH", f"/api/boards/{board_a}", {"name": renamed}, token_a)
    check("PATCH /api/boards/:id 重命名", status == 200 and payload["data"]["board"]["name"] == renamed)

    expect_code("排序：首个面板上移不报错", call("POST", f"/api/boards/{board_a}/reorder", {"direction": "up"}, token_a), 200, 0)
    expect_code("排序：末个面板下移不报错", call("POST", f"/api/boards/{board_b}/reorder", {"direction": "down"}, token_a), 200, 0)

    # 5. 越权：用户 B 操作用户 A 的面板
    expect_code("用户 B 改用户 A 面板返回 40300", call("PATCH", f"/api/boards/{board_a}", {"name": "hack"}, token_b), 403, 40300)
    expect_code("用户 B 删用户 A 面板返回 40300", call("DELETE", f"/api/boards/{board_a}", token=token_b), 403, 40300)

    # 6. 分栏 CRUD + 越权
    status, payload = call("POST", f"/api/boards/{board_a}/columns", {"name": f"分栏-{stamp}"}, token_a)
    check("POST /api/boards/:id/columns 创建分栏", status == 200 and payload["code"] == 0)
    column_id = payload["data"]["column"]["id"]
    expect_code("用户 B 在用户 A 面板下建分栏返回 40300", call("POST", f"/api/boards/{board_a}/columns", {"name": "hack"}, token_b), 403, 40300)

    status, payload = call("PATCH", f"/api/columns/{column_id}", {"name": f"分栏改名-{stamp}"}, token_a)
    check("PATCH /api/columns/:id 重命名分栏", status == 200 and payload["code"] == 0)
    expect_code("用户 B 改用户 A 分栏返回 40300", call("PATCH", f"/api/columns/{column_id}", {"name": "hack"}, token_b), 403, 40300)
    expect_code("排序：唯一分栏上移不报错", call("POST", f"/api/columns/{column_id}/reorder", {"direction": "up"}, token_a), 200, 0)

    # 7. 链接 CRUD + URL 校验 + 越权
    expect_code("非法 URL 返回 40005", call("POST", f"/api/columns/{column_id}/links", {"name": "bad", "url": "ftp://x.com"}, token_a), 400, 40005)
    status, payload = call("POST", f"/api/columns/{column_id}/links", {"name": f"deepseek-{stamp}", "url": "https://chat.deepseek.com"}, token_a)
    check("POST /api/columns/:id/links 创建链接", status == 200 and payload["code"] == 0)
    link_id = payload["data"]["link"]["id"]
    status, payload = call("POST", f"/api/columns/{column_id}/links", {"name": f"kimi-{stamp}", "url": "https://kimi.com"}, token_a)
    link_id_2 = payload["data"]["link"]["id"]

    status, payload = call("PATCH", f"/api/links/{link_id}", {"name": f"deepseek-renamed-{stamp}", "url": "http://example.com"}, token_a)
    check("PATCH /api/links/:id 更新链接", status == 200 and payload["data"]["link"]["url"] == "http://example.com")
    expect_code("用户 B 改用户 A 链接返回 40300", call("PATCH", f"/api/links/{link_id}", {"name": "hack", "url": "https://x.com"}, token_b), 403, 40300)
    expect_code("排序：首链接上移不报错", call("POST", f"/api/links/{link_id}/reorder", {"direction": "up"}, token_a), 200, 0)
    expect_code("排序：末链接下移不报错", call("POST", f"/api/links/{link_id_2}/reorder", {"direction": "down"}, token_a), 200, 0)

    status, payload = call("GET", "/api/boards", token=token_a)
    target = next((b for b in payload["data"]["boards"] if b["id"] == board_a), None)
    nested_ok = bool(target and target["columns"] and len(target["columns"][0]["links"]) == 2)
    check("嵌套结构：面板 > 分栏 > 链接 一次返回", nested_ok, str(target)[:160] if target else "未找到面板")

    expect_code("DELETE /api/links/:id 删除链接", call("DELETE", f"/api/links/{link_id}", token=token_a), 200, 0)
    expect_code("DELETE /api/columns/:id 删除分栏", call("DELETE", f"/api/columns/{column_id}", token=token_a), 200, 0)

    # 8. 级联删除：新建一条完整链路后删面板
    status, payload = call("POST", f"/api/boards/{board_a}/columns", {"name": "待级联分栏"}, token_a)
    cascade_col = payload["data"]["column"]["id"]
    status, payload = call("POST", f"/api/columns/{cascade_col}/links", {"name": "待级联链接", "url": "https://example.com"}, token_a)
    cascade_link = payload["data"]["link"]["id"]
    expect_code("DELETE /api/boards/:id 删除面板", call("DELETE", f"/api/boards/{board_a}", token=token_a), 200, 0)
    status, payload = call("GET", "/api/boards", token=token_a)
    flat_cols = [c["id"] for b in payload["data"]["boards"] for c in b["columns"]]
    flat_links = [l["id"] for b in payload["data"]["boards"] for c in b["columns"] for l in c["links"]]
    check("外键级联：分栏与链接一并消失", cascade_col not in flat_cols and cascade_link not in flat_links, f"cols={flat_cols}, links={flat_links}")

    # 清理第二个面板
    call("DELETE", f"/api/boards/{board_b}", token=token_a)

    # 9. 统一信封字段
    status, payload = call("GET", "/api/boards", token=token_a)
    check("统一响应信封含 code/message/data", status == 200 and set(payload.keys()) >= {"code", "message", "data"})

    # 10. CORS 跨域：cow8.cn 父域/子域、localhost、本机 IP 放行，外部域名拒绝
    allowed_origins = [
        "http://cow8.cn",
        "https://a.b.cow8.cn:8443",
        "http://localhost:5173",
        "http://127.0.0.1:18080",
        "http://192.168.1.3:8080",
    ]
    for origin in allowed_origins:
        status, headers = raw_headers("GET", "/api/boards", origin=origin, token=token_a)
        echoed = headers.get("access-control-allow-origin")
        check(f"CORS 放行 {origin}", status == 200 and echoed == origin, f"ACAO={echoed}")

    for origin in ["https://evil.example.com", "http://172.32.0.1"]:
        status, headers = raw_headers("GET", "/api/boards", origin=origin, token=token_a)
        check(f"CORS 拒绝 {origin}", status == 200 and "access-control-allow-origin" not in headers, f"ACAO={headers.get('access-control-allow-origin')}")

    status, headers = raw_headers(
        "OPTIONS", "/api/boards", origin="http://localhost:5173",
        extra={"Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,content-type"},
    )
    methods = headers.get("access-control-allow-methods", "")
    check(
        "CORS 预检 OPTIONS 返回允许的方法与凭据",
        status == 200
        and headers.get("access-control-allow-origin") == "http://localhost:5173"
        and "POST" in methods and "DELETE" in methods and "PUT" in methods
        and headers.get("access-control-allow-credentials") == "true",
        f"ACAM={methods}, ACAC={headers.get('access-control-allow-credentials')}",
    )

    passed = sum(1 for r in results if r["status"] == "PASS")
    failed = len(results) - passed
    finished = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    report = [
        "# SaaS 个人导航 · 黑盒测试报告",
        "",
        f"- 执行时间：{started} → {finished}",
        f"- 测试目标：{BASE}",
        "- 测试账号与密码从 secrets.env 读取；报告中已脱敏（绕过验证码，仅验证密码）",
        f"- 结果：**{passed} 通过 / {failed} 失败 / 共 {len(results)} 项**",
        "",
        "| # | 用例 | 结果 | 说明 |",
        "|---|------|------|------|",
    ]
    for i, r in enumerate(results, 1):
        detail = sanitize(r["detail"]).replace("|", "\\|").replace("\n", " ")
        report.append(f"| {i} | {r['name']} | {r['status']} | {detail} |")
    report += [
        "",
        "## 说明",
        "",
        "- 验证码发送/校验链路按要求不纳入黑盒测试。",
        "- 排序边界、越权、级联删除、CORS 放行/拒绝/预检均通过真实 HTTP 请求验证。",
        "- 测试产生的面板/分栏/链接在用例末尾已清理。",
    ]
    (OUT_DIR / "blackbox-report.md").write_text("\n".join(report) + "\n", encoding="utf-8")
    (OUT_DIR / "blackbox-results.json").write_text(
        json.dumps({"started": started, "finished": finished, "summary": {"passed": passed, "failed": failed}, "results": [{**r, "detail": sanitize(r["detail"])} for r in results]}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"\n结果: {passed} PASS / {failed} FAIL，报告已写入 back-box-testing/")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
