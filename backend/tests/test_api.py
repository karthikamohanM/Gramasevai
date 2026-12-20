from fastapi.testclient import TestClient


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_health_and_organizations(client: TestClient) -> None:
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/db-health").json() == {"status": "ok", "database": "connected"}

    orgs_resp = client.get("/api/v1/organizations")
    assert orgs_resp.status_code == 200
    orgs = orgs_resp.json()
    assert any(org["slug"] == "thiruchitrambalam" for org in orgs)

    depts_resp = client.get("/api/v1/organizations/thiruchitrambalam/departments")
    assert depts_resp.status_code == 200
    dept_names = {d["name"] for d in depts_resp.json()}
    assert {"Water Supply", "Streetlights", "Sanitation & Waste"}.issubset(dept_names)


def test_register_login_and_me(client: TestClient) -> None:
    reg_resp = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Karthik",
            "phone_number": "98765 43210",
            "password": "secretpassword",
        },
    )
    assert reg_resp.status_code == 201
    reg_data = reg_resp.json()
    assert reg_data["user"]["role"] == "resident"
    assert reg_data["user"]["phone_number"] == "9876543210"

    dup_resp = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Duplicate",
            "phone_number": "9876543210",
            "password": "secretpassword",
        },
    )
    assert dup_resp.status_code == 409

    login_resp = client.post(
        "/api/v1/auth/login",
        json={"phone_number": "9876543210", "password": "secretpassword"},
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]

    me_resp = client.get("/api/v1/auth/me", headers=_auth_header(token))
    assert me_resp.status_code == 200
    assert me_resp.json()["name"] == "Karthik"


def test_complaint_lifecycle_and_rbac(client: TestClient) -> None:
    depts = client.get("/api/v1/organizations/thiruchitrambalam/departments").json()
    water_dept_id = next(d["id"] for d in depts if d["name"] == "Water Supply")

    resident_token = client.post(
        "/api/v1/auth/login",
        json={"phone_number": "9000000003", "password": "resident123"},
    ).json()["access_token"]

    staff_login = client.post(
        "/api/v1/auth/login",
        json={"phone_number": "9000000002", "password": "staff123"},
    ).json()
    staff_token = staff_login["access_token"]
    staff_id = staff_login["user"]["id"]

    admin_token = client.post(
        "/api/v1/auth/login",
        json={"phone_number": "9000000001", "password": "admin123"},
    ).json()["access_token"]

    # Resident submits complaint
    create_resp = client.post(
        "/api/v1/complaints",
        headers=_auth_header(resident_token),
        json={
            "title": "Broken water pipe near Mariamman temple",
            "description": "Water has been leaking since morning near Ward 3 main valve.",
            "department_id": water_dept_id,
            "location_details": "Ward 3, East Street",
        },
    )
    assert create_resp.status_code == 201
    complaint = create_resp.json()
    complaint_id = complaint["id"]
    assert complaint["status"] == "submitted"
    assert complaint["department_name"] == "Water Supply"
    assert len(complaint["status_history"]) == 1

    # Another resident cannot view someone else's complaint
    other_resident_token = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Meena",
            "phone_number": "9123456789",
            "password": "password123",
        },
    ).json()["access_token"]
    assert (
        client.get(
            f"/api/v1/complaints/{complaint_id}",
            headers=_auth_header(other_resident_token),
        ).status_code
        == 403
    )
    assert (
        client.get("/api/v1/complaints", headers=_auth_header(other_resident_token)).json()
        == []
    )

    # Resident cannot update status or assign
    assert (
        client.patch(
            f"/api/v1/complaints/{complaint_id}/status",
            headers=_auth_header(resident_token),
            json={"status": "verified"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/complaints/{complaint_id}/assign",
            headers=_auth_header(staff_token),
            json={"assigned_to": staff_id},
        ).status_code
        == 403
    )

    # Admin verifies and assigns to staff
    verify_resp = client.patch(
        f"/api/v1/complaints/{complaint_id}/status",
        headers=_auth_header(admin_token),
        json={"status": "verified", "notes": "Confirmed by ward clerk"},
    )
    assert verify_resp.status_code == 200
    assert verify_resp.json()["status"] == "verified"

    assign_resp = client.post(
        f"/api/v1/complaints/{complaint_id}/assign",
        headers=_auth_header(admin_token),
        json={"assigned_to": staff_id, "notes": "Please repair valve"},
    )
    assert assign_resp.status_code == 200
    assigned_data = assign_resp.json()
    assert assigned_data["status"] == "assigned"
    assert len(assigned_data["assignments"]) == 1
    assert assigned_data["assignments"][0]["is_active"] is True

    # Staff sees it under assigned_to_me and moves it to in_progress -> completed
    assigned_list = client.get(
        "/api/v1/complaints?assigned_to_me=true",
        headers=_auth_header(staff_token),
    )
    assert assigned_list.status_code == 200
    assert any(item["id"] == complaint_id for item in assigned_list.json())

    in_progress = client.patch(
        f"/api/v1/complaints/{complaint_id}/status",
        headers=_auth_header(staff_token),
        json={"status": "in_progress", "notes": "Replacement coupling brought"},
    )
    assert in_progress.status_code == 200
    assert in_progress.json()["status"] == "in_progress"

    completed = client.patch(
        f"/api/v1/complaints/{complaint_id}/status",
        headers=_auth_header(staff_token),
        json={"status": "completed", "notes": "Valve fixed and tested"},
    )
    assert completed.status_code == 200
    completed_data = completed.json()
    assert completed_data["status"] == "completed"
    assert [h["status"] for h in completed_data["status_history"]] == [
        "submitted",
        "verified",
        "assigned",
        "in_progress",
        "completed",
    ]

    # Invalid transition from completed fails
    invalid_resp = client.patch(
        f"/api/v1/complaints/{complaint_id}/status",
        headers=_auth_header(admin_token),
        json={"status": "in_progress"},
    )
    assert invalid_resp.status_code == 400


def test_admin_staff_management_and_summary(client: TestClient) -> None:
    resident_token = client.post(
        "/api/v1/auth/login",
        json={"phone_number": "9000000003", "password": "resident123"},
    ).json()["access_token"]
    staff_token = client.post(
        "/api/v1/auth/login",
        json={"phone_number": "9000000002", "password": "staff123"},
    ).json()["access_token"]
    admin_token = client.post(
        "/api/v1/auth/login",
        json={"phone_number": "9000000001", "password": "admin123"},
    ).json()["access_token"]

    # Resident cannot list staff, create staff, or read summary
    assert client.get("/api/v1/users/staff", headers=_auth_header(resident_token)).status_code == 403
    assert client.get("/api/v1/complaints/summary", headers=_auth_header(resident_token)).status_code == 403

    # Staff cannot create new staff accounts
    assert (
        client.post(
            "/api/v1/users",
            headers=_auth_header(staff_token),
            json={
                "name": "Unauthorized Staff",
                "phone_number": "9888888888",
                "password": "password123",
                "role": "staff",
            },
        ).status_code
        == 403
    )

    # Admin lists existing staff/admin users
    staff_list_resp = client.get("/api/v1/users/staff", headers=_auth_header(admin_token))
    assert staff_list_resp.status_code == 200
    assert len(staff_list_resp.json()) >= 2

    # Admin creates a new field staff user and verifies login works
    create_staff_resp = client.post(
        "/api/v1/users",
        headers=_auth_header(admin_token),
        json={
            "name": "Suresh Electrician",
            "phone_number": "9888877777",
            "password": "workerpassword",
            "role": "staff",
        },
    )
    assert create_staff_resp.status_code == 201
    new_staff = create_staff_resp.json()
    assert new_staff["role"] == "staff"

    login_new_staff = client.post(
        "/api/v1/auth/login",
        json={"phone_number": "9888877777", "password": "workerpassword"},
    )
    assert login_new_staff.status_code == 200

    # Resident submits a complaint and admin checks summary
    depts = client.get("/api/v1/organizations/thiruchitrambalam/departments").json()
    streetlights_id = next(d["id"] for d in depts if d["name"] == "Streetlights")

    client.post(
        "/api/v1/complaints",
        headers=_auth_header(resident_token),
        json={
            "title": "Streetlight fuse blown",
            "description": "Lamp post 12 near temple tank is dark at night.",
            "department_id": streetlights_id,
        },
    )

    summary_resp = client.get("/api/v1/complaints/summary", headers=_auth_header(admin_token))
    assert summary_resp.status_code == 200
    summary = summary_resp.json()
    assert summary["total"] >= 1
    assert summary["unassigned"] >= 1
    assert summary["by_status"]["submitted"] >= 1
    assert any(
        item["department_name"] == "Streetlights" and item["count"] >= 1
        for item in summary["by_department"]
    )


def test_self_service_and_admin_password_reset(client: TestClient) -> None:
    # Self-service forgot-password for unknown phone does not leak existence
    unknown_resp = client.post(
        "/api/v1/auth/forgot-password",
        json={"phone_number": "9999911111"},
    )
    assert unknown_resp.status_code == 200
    assert unknown_resp.json()["dev_reset_code"] is None

    # Resident requests reset code (dev mode preview returns 6-digit code)
    forgot_resp = client.post(
        "/api/v1/auth/forgot-password",
        json={"phone_number": "9000000003"},
    )
    assert forgot_resp.status_code == 200
    reset_code = forgot_resp.json()["dev_reset_code"]
    assert reset_code is not None and len(reset_code) == 6

    # Wrong code fails
    wrong_resp = client.post(
        "/api/v1/auth/reset-password",
        json={
            "phone_number": "9000000003",
            "reset_code": "000000" if reset_code != "000000" else "111111",
            "new_password": "newpass123",
        },
    )
    assert wrong_resp.status_code == 400

    # Correct code resets password and cannot be reused
    ok_resp = client.post(
        "/api/v1/auth/reset-password",
        json={
            "phone_number": "9000000003",
            "reset_code": reset_code,
            "new_password": "newpass123",
        },
    )
    assert ok_resp.status_code == 200

    reuse_resp = client.post(
        "/api/v1/auth/reset-password",
        json={
            "phone_number": "9000000003",
            "reset_code": reset_code,
            "new_password": "anotherpass",
        },
    )
    assert reuse_resp.status_code == 400

    # Resident logs in with new password
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"phone_number": "9000000003", "password": "newpass123"},
        ).status_code
        == 200
    )

    # Admin lists users and issues a reset code + direct temporary password
    admin_token = client.post(
        "/api/v1/auth/login",
        json={"phone_number": "9000000001", "password": "admin123"},
    ).json()["access_token"]

    users_resp = client.get(
        "/api/v1/users?search=9000000003",
        headers=_auth_header(admin_token),
    )
    assert users_resp.status_code == 200
    resident_id = users_resp.json()[0]["id"]

    # Mode 1: Admin generates a 6-digit code for the resident
    admin_code_resp = client.post(
        f"/api/v1/users/{resident_id}/reset-password",
        headers=_auth_header(admin_token),
        json={},
    )
    assert admin_code_resp.status_code == 200
    issued_code = admin_code_resp.json()["reset_code"]
    assert issued_code is not None and len(issued_code) == 6

    # Mode 2: Admin directly sets a temporary password
    admin_direct_resp = client.post(
        f"/api/v1/users/{resident_id}/reset-password",
        headers=_auth_header(admin_token),
        json={"new_password": "temppass456"},
    )
    assert admin_direct_resp.status_code == 200
    assert admin_direct_resp.json()["mode"] == "direct"

    assert (
        client.post(
            "/api/v1/auth/login",
            json={"phone_number": "9000000003", "password": "temppass456"},
        ).status_code
        == 200
    )


def test_complaint_photo_uploads_for_resident_and_staff(client: TestClient) -> None:
    import shutil
    from app.core.config import settings

    resident_token = client.post(
        "/api/v1/auth/login",
        json={"phone_number": "9000000003", "password": "resident123"},
    ).json()["access_token"]
    staff_token = client.post(
        "/api/v1/auth/login",
        json={"phone_number": "9000000002", "password": "staff123"},
    ).json()["access_token"]

    # Minimal valid 1x1 PNG bytes
    valid_png = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\rIDATx\x9cc`\x00\x00"
        b"\x00\x02\x00\x01H\xaf\xa4q\x00\x00\x00\x00IEND\xaeB`\x82"
    )

    create_resp = client.post(
        "/api/v1/complaints",
        headers=_auth_header(resident_token),
        json={
            "title": "Blocked drain near school",
            "description": "Drainage overflow on East Street",
        },
    )
    assert create_resp.status_code == 201
    complaint_id = create_resp.json()["id"]

    try:
        # Invalid file content fails even with image/png mime header
        bad_resp = client.post(
            f"/api/v1/complaints/{complaint_id}/attachments",
            headers=_auth_header(resident_token),
            files=[("files", ("fake.png", b"not-a-png", "image/png"))],
        )
        assert bad_resp.status_code == 400

        # Resident cannot upload a "completed" stage photo
        forbidden_stage = client.post(
            f"/api/v1/complaints/{complaint_id}/attachments",
            headers=_auth_header(resident_token),
            data={"stage": "completed"},
            files=[("files", ("issue.png", valid_png, "image/png"))],
        )
        assert forbidden_stage.status_code == 403

        # Resident uploads reported issue photo
        rep_upload = client.post(
            f"/api/v1/complaints/{complaint_id}/attachments",
            headers=_auth_header(resident_token),
            data={"stage": "reported", "caption": "Overflow near gate"},
            files=[("files", ("issue.png", valid_png, "image/png"))],
        )
        assert rep_upload.status_code == 201
        rep_data = rep_upload.json()
        assert len(rep_data) == 1
        assert rep_data[0]["stage"] == "reported"

        # Static file serving returns 200
        assert client.get(rep_data[0]["url"]).status_code == 200

        # Staff transitions to in_progress and uploads ongoing work photo linked to history
        in_prog = client.patch(
            f"/api/v1/complaints/{complaint_id}/status",
            headers=_auth_header(staff_token),
            json={"status": "verified", "notes": "Verified"},
        )
        assert in_prog.status_code == 200

        work_resp = client.patch(
            f"/api/v1/complaints/{complaint_id}/status",
            headers=_auth_header(staff_token),
            json={"status": "in_progress", "notes": "Clearing silt"},
        )
        assert work_resp.status_code == 200
        in_progress_history_id = work_resp.json()["status_history"][-1]["id"]

        staff_upload = client.post(
            f"/api/v1/complaints/{complaint_id}/attachments",
            headers=_auth_header(staff_token),
            data={
                "stage": "in_progress",
                "status_history_id": in_progress_history_id,
                "caption": "Excavation in progress",
            },
            files=[("files", ("work.png", valid_png, "image/png"))],
        )
        assert staff_upload.status_code == 201
        assert staff_upload.json()[0]["stage"] == "in_progress"

        # Staff marks completed and uploads completion photo
        done_resp = client.patch(
            f"/api/v1/complaints/{complaint_id}/status",
            headers=_auth_header(staff_token),
            json={"status": "completed", "notes": "Drain cleared"},
        )
        assert done_resp.status_code == 200
        done_history_id = done_resp.json()["status_history"][-1]["id"]

        comp_upload = client.post(
            f"/api/v1/complaints/{complaint_id}/attachments",
            headers=_auth_header(staff_token),
            data={
                "stage": "completed",
                "status_history_id": done_history_id,
                "caption": "Drain clean after work",
            },
            files=[("files", ("after.png", valid_png, "image/png"))],
        )
        assert comp_upload.status_code == 201

        detail = client.get(
            f"/api/v1/complaints/{complaint_id}",
            headers=_auth_header(resident_token),
        ).json()
        assert len(detail["attachments"]) == 3
        assert [a["stage"] for a in detail["attachments"]] == [
            "reported",
            "in_progress",
            "completed",
        ]
        assert len(detail["status_history"][-1]["attachments"]) == 1
    finally:
        shutil.rmtree(settings.UPLOAD_DIR / "complaints" / complaint_id, ignore_errors=True)
