# SaaS 个人导航 · 黑盒测试报告

- 执行时间：2026-12-24 00:39:16 → 2026-12-24 00:39:28
- 测试目标：http://127.0.0.1:18080
- 测试账号与密码从 secrets.env 读取；报告中已脱敏（绕过验证码，仅验证密码）
- 结果：**56 通过 / 0 失败 / 共 56 项**

| # | 用例 | 结果 | 说明 |
|---|------|------|------|
| 1 | 未带 token 访问 /api/boards 返回 40100 | PASS | HTTP 401, code=40100, message=未登录或 token 无效/过期 |
| 2 | 非法 token 返回 40100 | PASS | HTTP 401, code=40100, message=未登录或 token 无效/过期 |
| 3 | 非法账号格式返回 40001 | PASS | HTTP 400, code=40001, message=账号格式错误（非邮箱/手机号） |
| 4 | 密码错误返回 40003（邮箱账号） | PASS | HTTP 400, code=40003, message=密码错误 |
| 5 | 手机号测试账号免验证码注册/登录成功 | PASS |  |
| 6 | 邮箱测试账号免验证码注册/登录成功 | PASS |  |
| 7 | 手机号免密码登录成功（空密码） | PASS | {'code': 0, 'message': 'ok', 'data': {'token': 'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJzdWIiOjEsImV4cCI6MTc5ODY0ODc1Nyw |
| 8 | 邮箱空密码登录仍被拒绝 | PASS | HTTP 400, code=40003, message=密码错误 |
| 9 | GET /api/auth/me 返回当前用户 | PASS | {'code': 0, 'message': 'ok', 'data': {'user': {'id': 1, 'email': None, 'phone': '<TEST_PHONE>'}}} |
| 10 | 邮箱注册不带手机号成功（手机号选填） | PASS | HTTP 200, code=0, message=ok |
| 11 | 邮箱注册带合法手机号成功 | PASS | HTTP 200, code=0, message=ok |
| 12 | 邮箱格式非法返回 40008 | PASS | HTTP 400, code=40008, message=邮箱格式错误 |
| 13 | 手机号号段非法返回 40007 | PASS | HTTP 400, code=40007, message=手机号格式错误 |
| 14 | 邮箱重复注册返回 40004 | PASS | HTTP 409, code=40004, message=账号已注册 |
| 15 | 手机号重复注册返回 40004 | PASS | HTTP 409, code=40004, message=账号已注册 |
| 16 | 发码接口拒绝手机号目标返回 40008 | PASS | HTTP 400, code=40008, message=邮箱格式错误 |
| 17 | POST /api/boards 创建面板 | PASS | {'code': 0, 'message': 'ok', 'data': {'board': {'id': 93, 'name': '黑盒面板A-1798043956', 'position': 14}}} |
| 18 | POST /api/boards 创建第二个面板 | PASS |  |
| 19 | GET /api/boards 一次拉全且含新面板 | PASS | 共 8 个面板 |
| 20 | 未设置最后面板时 active_board_id 为 null | PASS | None |
| 21 | PUT /api/boards/active 设置最后面板 | PASS | HTTP 200, code=0, message=ok |
| 22 | GET /api/boards 返回服务端记住的面板 | PASS | active=96, expect=96 |
| 23 | 换设备重新登录后恢复到记住的面板 | PASS | active=96 |
| 24 | 设置他人面板为 active 返回 40300 | PASS | HTTP 403, code=40300, message=无权访问该资源 |
| 25 | 删除当前 active 面板 | PASS | HTTP 200, code=0, message=ok |
| 26 | 删除 active 面板后引用被清空 | PASS | active=None |
| 27 | PATCH /api/boards/:id 重命名 | PASS |  |
| 28 | 排序：首个面板上移不报错 | PASS | HTTP 200, code=0, message=ok |
| 29 | 排序：末个面板下移不报错 | PASS | HTTP 200, code=0, message=ok |
| 30 | 用户 B 改用户 A 面板返回 40300 | PASS | HTTP 403, code=40300, message=无权访问该资源 |
| 31 | 用户 B 删用户 A 面板返回 40300 | PASS | HTTP 403, code=40300, message=无权访问该资源 |
| 32 | POST /api/boards/:id/columns 创建分栏 | PASS |  |
| 33 | 用户 B 在用户 A 面板下建分栏返回 40300 | PASS | HTTP 403, code=40300, message=无权访问该资源 |
| 34 | PATCH /api/columns/:id 重命名分栏 | PASS |  |
| 35 | 用户 B 改用户 A 分栏返回 40300 | PASS | HTTP 403, code=40300, message=无权访问该资源 |
| 36 | 排序：唯一分栏上移不报错 | PASS | HTTP 200, code=0, message=ok |
| 37 | 非法 URL 返回 40005 | PASS | HTTP 400, code=40005, message=URL 格式错误（非 http/https） |
| 38 | POST /api/columns/:id/links 创建链接 | PASS |  |
| 39 | PATCH /api/links/:id 更新链接 | PASS |  |
| 40 | 用户 B 改用户 A 链接返回 40300 | PASS | HTTP 403, code=40300, message=无权访问该资源 |
| 41 | 排序：首链接上移不报错 | PASS | HTTP 200, code=0, message=ok |
| 42 | 排序：末链接下移不报错 | PASS | HTTP 200, code=0, message=ok |
| 43 | 嵌套结构：面板 > 分栏 > 链接 一次返回 | PASS | {'id': 93, 'name': '黑盒面板A-1798043956-renamed', 'position': 13, 'columns': [{'id': 94, 'name': '分栏改名-1798043956', 'position': 0, 'links': [{'id': 388, 'name': 'd |
| 44 | DELETE /api/links/:id 删除链接 | PASS | HTTP 200, code=0, message=ok |
| 45 | DELETE /api/columns/:id 删除分栏 | PASS | HTTP 200, code=0, message=ok |
| 46 | DELETE /api/boards/:id 删除面板 | PASS | HTTP 200, code=0, message=ok |
| 47 | 外键级联：分栏与链接一并消失 | PASS | cols=[23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 39, 40, 41], links=[30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161, 162, 163, 164, 165, 166, 167, 168, 169, 170, 171, 172, 173, 174, 175, 176, 177, 178, 179, 180, 181, 182, 183, 184, 185, 186, 187, 188, 189, 190, 191, 192, 193, 194, 195, 196, 197, 198, 199, 200, 201, 202, 341, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 213, 214, 215, 216, 217, 218, 219, 220, 221, 222, 223, 224, 225, 226, 227, 228, 229, 230, 231, 331, 332, 333, 334, 335, 336, 337, 338, 339, 340, 232, 233, 234, 235, 236, 237, 238, 239, 240, 241, 242, 243, 244, 245, 246, 247, 248, 249, 250, 251, 252, 253, 254, 255, 256, 257, 258, 259, 260, 261, 262, 263, 264, 265, 266, 267, 268, 269, 272, 273, 274, 275, 276, 277, 278, 279, 280, 281, 282, 283, 284, 285, 286, 287, 288, 289, 290, 291, 292, 293, 294, 295, 296, 297, 299, 300, 301, 302] |
| 48 | 统一响应信封含 code/message/data | PASS |  |
| 49 | CORS 放行 http://cow8.cn | PASS | ACAO=http://cow8.cn |
| 50 | CORS 放行 https://a.b.cow8.cn:8443 | PASS | ACAO=https://a.b.cow8.cn:8443 |
| 51 | CORS 放行 http://localhost:5173 | PASS | ACAO=http://localhost:5173 |
| 52 | CORS 放行 http://127.0.0.1:18080 | PASS | ACAO=http://127.0.0.1:18080 |
| 53 | CORS 放行 http://192.168.1.3:8080 | PASS | ACAO=http://192.168.1.3:8080 |
| 54 | CORS 拒绝 https://evil.example.com | PASS | ACAO=None |
| 55 | CORS 拒绝 http://172.32.0.1 | PASS | ACAO=None |
| 56 | CORS 预检 OPTIONS 返回允许的方法与凭据 | PASS | ACAM=GET,POST,PATCH,PUT,DELETE,OPTIONS, ACAC=true |

## 说明

- 验证码发送/校验链路按要求不纳入黑盒测试。
- 排序边界、越权、级联删除、CORS 放行/拒绝/预检均通过真实 HTTP 请求验证。
- 测试产生的面板/分栏/链接在用例末尾已清理。
