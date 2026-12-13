"""End-to-end tests covering FR-01 through FR-10 for Personalized Learning OS MVP."""

from __future__ import annotations

from sqlalchemy import select

from backend.auth import create_access_token
from backend.models import LearningOutcome, Question, Resource, User


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_health_frontend_and_curriculum(client):
    test_client, _ = client

    res = test_client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    home = test_client.get("/")
    assert home.status_code == 200
    assert "Personalized Learning OS" in home.text

    subjects = test_client.get("/api/subjects")
    assert subjects.status_code == 200
    data = subjects.json()
    assert len(data) == 1
    assert data[0]["name"] == "Mathematics: Foundational Algebra"
    assert len(data[0]["topics"]) == 4
    total_outcomes = sum(len(t["outcomes"]) for t in data[0]["topics"])
    assert total_outcomes == 8


def test_auth_register_login_and_role_guards(client):
    test_client, _ = client

    # Unauthenticated access blocked
    assert test_client.get("/api/dashboard").status_code == 401

    # Register new student
    reg = test_client.post(
        "/api/auth/register",
        json={"name": "Maya Patel", "email": "maya@example.com", "password": "password123", "role": "student"},
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    assert reg.json()["user"]["role"] == "student"

    # Duplicate email returns 409
    dup = test_client.post(
        "/api/auth/register",
        json={"name": "Maya Two", "email": "maya@example.com", "password": "password123", "role": "student"},
    )
    assert dup.status_code == 409

    # Wrong password returns 401
    bad_login = test_client.post(
        "/api/auth/login",
        json={"email": "maya@example.com", "password": "wrongpassword"},
    )
    assert bad_login.status_code == 401

    # Student cannot access teacher routes (403)
    assert test_client.get("/api/teacher/overview", headers=_auth_header(token)).status_code == 403


def test_full_student_diagnostic_gap_learning_path_and_followup_flow(client):
    test_client, SessionFactory = client

    # Sign in as demo student
    login = test_client.post(
        "/api/auth/login",
        json={"email": "student@personalos.edu", "password": "student123"},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]
    headers = _auth_header(token)

    # FR-01 & FR-02: Fetch full diagnostic quiz; every question maps to an outcome
    quiz_res = test_client.get("/api/assessments/quiz?assessment_type=diagnostic", headers=headers)
    assert quiz_res.status_code == 200
    quiz = quiz_res.json()
    assert len(quiz["questions"]) == 16
    assert all(q["outcome_id"] and q["outcome_code"] for q in quiz["questions"])

    # Prepare answers:
    # ALG-1.1 -> both correct (100% Strong)
    # ALG-1.2 -> 1 correct, 1 wrong (50% Needs improvement)
    # ALG-2.1 -> both wrong (0% Not yet understood)
    # Remaining outcomes -> both correct
    with SessionFactory() as db:
        q_map = {q.id: q for q in db.scalars(select(Question)).all()}
        o_map = {o.id: o.code for o in db.scalars(select(LearningOutcome)).all()}

    # Verify correct answers are distributed across multiple option slots (not all option A)
    correct_indices = {q["options"].index(q_map[q["id"]].correct_option) for q in quiz["questions"]}
    assert len(correct_indices) >= 3

    seen_per_outcome: dict[str, int] = {}
    answers = []
    for q in quiz["questions"]:
        db_q = q_map[q["id"]]
        code = o_map[db_q.outcome_id]
        idx = seen_per_outcome.get(code, 0)
        seen_per_outcome[code] = idx + 1

        wrong_opt = next(opt for opt in q["options"] if opt != db_q.correct_option)
        if code == "ALG-2.1":
            chosen = wrong_opt
        elif code == "ALG-1.2" and idx == 1:
            chosen = wrong_opt
        else:
            chosen = db_q.correct_option
        answers.append({"question_id": q["id"], "selected_option": chosen})

    # FR-03, FR-04, FR-05, FR-06: Submit diagnostic and inspect gap report + recommendations
    submit_res = test_client.post(
        "/api/assessments/submit",
        headers=headers,
        json={"subject_id": quiz["subject_id"], "assessment_type": "diagnostic", "answers": answers},
    )
    assert submit_res.status_code == 201
    report = submit_res.json()
    assert report["correct_count"] == 13
    assert report["total_questions"] == 16

    by_code = {item["outcome_code"]: item for item in report["gap_report"]}
    assert by_code["ALG-1.1"]["mastery_status"] == "strong"
    assert by_code["ALG-1.2"]["mastery_status"] == "needs_improvement"
    assert by_code["ALG-2.1"]["mastery_status"] == "not_understood"

    # Only gap outcomes (ALG-1.2, ALG-2.1) should appear in recommendations, with reasons
    rec_codes = {r["outcome_code"] for r in report["recommendations"]}
    assert rec_codes == {"ALG-1.2", "ALG-2.1"}
    assert all("Recommended because" in r["recommendation_reason"] for r in report["recommendations"])
    assert all(r["source"] and r["difficulty_level"] and r["estimated_minutes"] > 0 for r in report["recommendations"])

    # Learning path prioritizes foundational ALG-1.2 before ALG-2.1
    path_res = test_client.get("/api/learning-path", headers=headers)
    assert path_res.status_code == 200
    path = path_res.json()
    assert [s["outcome_code"] for s in path["steps"]] == ["ALG-1.2", "ALG-2.1"]
    assert path["needs_reassessment"] is False

    # Student completes one recommended resource
    first_rec_id = path["steps"][0]["recommended_resources"][0]["resource_id"]
    comp_res = test_client.post(
        f"/api/resources/{first_rec_id}/complete",
        headers=headers,
        json={"completed": True},
    )
    assert comp_res.status_code == 200
    assert comp_res.json()["completed"] is True

    path_after = test_client.get("/api/learning-path", headers=headers).json()
    assert path_after["needs_reassessment"] is True

    # FR-09: Follow-up assessment targets only gap outcomes (ALG-1.2 & ALG-2.1) with follow_up questions
    fu_quiz = test_client.get("/api/assessments/quiz?assessment_type=follow_up", headers=headers).json()
    fu_codes = {q["outcome_code"] for q in fu_quiz["questions"]}
    assert fu_codes == {"ALG-1.2", "ALG-2.1"}
    assert all(q["is_follow_up"] for q in fu_quiz["questions"])

    # Student answers all follow-up questions correctly
    fu_answers = [
        {"question_id": q["id"], "selected_option": q_map[q["id"]].correct_option}
        for q in fu_quiz["questions"]
    ]
    fu_submit = test_client.post(
        "/api/assessments/submit",
        headers=headers,
        json={"subject_id": fu_quiz["subject_id"], "assessment_type": "follow_up", "answers": fu_answers},
    )
    assert fu_submit.status_code == 201
    assert fu_submit.json()["score_percent"] == 100.0
    assert fu_submit.json()["recommendations"] == []

    # FR-07 & FR-10: Dashboard shows 100% progress, 0 gaps, 2 assessments in history, 1 completed resource
    dash = test_client.get("/api/dashboard", headers=headers).json()
    assert dash["overall_progress_percent"] == 100.0
    assert dash["strong_count"] == 8
    assert dash["needs_improvement_count"] == 0
    assert dash["not_understood_count"] == 0
    assert dash["completed_resources_count"] == 1
    assert len(dash["assessment_history"]) == 2


def test_teacher_review_resources_and_question_mappings(client):
    test_client, SessionFactory = client

    teacher_login = test_client.post(
        "/api/auth/login",
        json={"email": "teacher@personalos.edu", "password": "teacher123"},
    )
    assert teacher_login.status_code == 200
    t_headers = _auth_header(teacher_login.json()["access_token"])

    # FR-08: Overview, resource review queue, and question mapping list
    ov = test_client.get("/api/teacher/overview", headers=t_headers)
    assert ov.status_code == 200
    assert ov.json()["pending_resources"] == 2

    pending = test_client.get("/api/teacher/resources?review_status=pending", headers=t_headers).json()
    assert len(pending) == 2
    pending_id = pending[0]["id"]

    # Approve the pending resource
    approve_res = test_client.patch(
        f"/api/teacher/resources/{pending_id}/review",
        headers=t_headers,
        json={"review_status": "approved", "teacher_feedback": "Clear practice drills."},
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["review_status"] == "approved"

    # Verify overview pending count dropped to 1
    ov_after = test_client.get("/api/teacher/overview", headers=t_headers).json()
    assert ov_after["pending_resources"] == 1

    # Flag a question mapping and check overview count
    qs = test_client.get("/api/teacher/questions", headers=t_headers).json()
    target_q = qs[0]
    with SessionFactory() as db:
        outcomes = db.scalars(select(LearningOutcome).order_by(LearningOutcome.id)).all()
        alt_outcome = next(o for o in outcomes if o.id != target_q["outcome_id"])

    review_q = test_client.post(
        f"/api/teacher/questions/{target_q['id']}/review",
        headers=t_headers,
        json={
            "status": "flagged",
            "feedback": "Better aligned with alternate outcome.",
            "reassign_outcome_id": alt_outcome.id,
        },
    )
    assert review_q.status_code == 200
    assert review_q.json()["latest_review_status"] == "flagged"
    assert review_q.json()["outcome_id"] == alt_outcome.id

    ov_flagged = test_client.get("/api/teacher/overview", headers=t_headers).json()
    assert ov_flagged["flagged_questions"] == 1


def test_vercel_serverless_rehydrates_signed_token_user(client, monkeypatch):
    test_client, _ = client

    # Token minted on another serverless container for a user not yet in this container's /tmp DB
    ghost_user = User(
        id=999,
        name="Cold Start Student",
        email="coldstart@example.com",
        role="student",
        password_hash="unused",
    )
    token = create_access_token(ghost_user)
    headers = _auth_header(token)

    # Without VERCEL env, missing DB user returns 401 "User not found"
    monkeypatch.delenv("VERCEL", raising=False)
    missing_res = test_client.get("/api/auth/me", headers=headers)
    assert missing_res.status_code == 401
    assert missing_res.json()["detail"] == "User not found"

    # With VERCEL=1 and no DATABASE_URL, verified token user is rehydrated across containers
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    me_res = test_client.get("/api/auth/me", headers=headers)
    assert me_res.status_code == 200
    assert me_res.json()["email"] == "coldstart@example.com"
    assert me_res.json()["name"] == "Cold Start Student"

    dash_res = test_client.get("/api/dashboard", headers=headers)
    assert dash_res.status_code == 200
    assert dash_res.json()["student_name"] == "Cold Start Student"


def test_teacher_student_performances_and_add_generate_questions(client):
    test_client, SessionFactory = client

    # Student takes a topic diagnostic quiz so test history exists
    s_login = test_client.post(
        "/api/auth/login",
        json={"email": "student@personalos.edu", "password": "student123"},
    )
    s_headers = _auth_header(s_login.json()["access_token"])

    # Student cannot access teacher student performance or question creation endpoints
    assert test_client.get("/api/teacher/students", headers=s_headers).status_code == 403
    assert test_client.post(
        "/api/teacher/questions/generate",
        headers=s_headers,
        json={"outcome_id": 1, "count": 1},
    ).status_code == 403

    quiz = test_client.get("/api/assessments/quiz?assessment_type=diagnostic", headers=s_headers).json()
    with SessionFactory() as db:
        q_map = {q.id: q for q in db.scalars(select(Question)).all()}
        first_outcome = db.scalars(select(LearningOutcome).order_by(LearningOutcome.id)).first()

    answers = [{"question_id": q["id"], "selected_option": q_map[q["id"]].correct_option} for q in quiz["questions"]]
    submit_res = test_client.post(
        "/api/assessments/submit",
        headers=s_headers,
        json={"subject_id": quiz["subject_id"], "assessment_type": "diagnostic", "answers": answers},
    )
    assert submit_res.status_code == 201

    # Teacher inspects student performances
    t_login = test_client.post(
        "/api/auth/login",
        json={"email": "teacher@personalos.edu", "password": "teacher123"},
    )
    t_headers = _auth_header(t_login.json()["access_token"])

    students_res = test_client.get("/api/teacher/students", headers=t_headers)
    assert students_res.status_code == 200
    students_data = students_res.json()
    assert len(students_data) >= 1
    aarav = next(s for s in students_data if s["student_email"] == "student@personalos.edu")
    assert aarav["student_name"] == "Aarav Sharma"
    assert aarav["assessments_count"] == 1
    assert aarav["latest_score_percent"] == 100.0
    assert aarav["average_score_percent"] == 100.0
    assert aarav["strong_count"] == 8
    assert len(aarav["assessments"]) == 1

    # Teacher manually adds a new question (and invalid correct_option is rejected)
    bad_add = test_client.post(
        "/api/teacher/questions",
        headers=t_headers,
        json={
            "outcome_id": first_outcome.id,
            "question_text": "Evaluate: 2 + 3 × 4",
            "options": ["14", "20", "10", "12"],
            "correct_option": "99",
        },
    )
    assert bad_add.status_code == 400

    add_res = test_client.post(
        "/api/teacher/questions",
        headers=t_headers,
        json={
            "outcome_id": first_outcome.id,
            "question_text": "Evaluate: 2 + 3 × 4",
            "options": ["20", "14", "10", "12"],
            "correct_option": "14",
            "explanation": "Multiply first: 3 × 4 = 12, then 2 + 12 = 14.",
            "difficulty": "foundational",
            "is_follow_up": False,
        },
    )
    assert add_res.status_code == 201
    created_q = add_res.json()
    assert created_q["outcome_id"] == first_outcome.id
    assert created_q["correct_option"] == "14"

    # Teacher generates 3 fresh questions for the outcome and saves the first draft
    gen_res = test_client.post(
        "/api/teacher/questions/generate",
        headers=t_headers,
        json={
            "outcome_id": first_outcome.id,
            "count": 3,
            "difficulty": "intermediate",
            "is_follow_up": True,
            "use_ai": False,
        },
    )
    assert gen_res.status_code == 200
    drafts = gen_res.json()
    assert len(drafts) == 3
    for d in drafts:
        assert len(d["options"]) == 4
        assert len(set(d["options"])) == 4
        assert d["correct_option"] in d["options"]
        assert d["generator_source"] == "algebra_engine"

    save_gen = test_client.post(
        "/api/teacher/questions",
        headers=t_headers,
        json={
            "outcome_id": drafts[0]["outcome_id"],
            "question_text": drafts[0]["question_text"],
            "options": drafts[0]["options"],
            "correct_option": drafts[0]["correct_option"],
            "explanation": drafts[0]["explanation"],
            "difficulty": drafts[0]["difficulty"],
            "is_follow_up": drafts[0]["is_follow_up"],
        },
    )
    assert save_gen.status_code == 201

    # Verify newly added diagnostic question appears in student diagnostic quiz
    updated_quiz = test_client.get("/api/assessments/quiz?assessment_type=diagnostic", headers=s_headers).json()
    assert any(q["question_text"] == "Evaluate: 2 + 3 × 4" for q in updated_quiz["questions"])
