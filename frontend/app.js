const { useState, useEffect, useCallback, useMemo } = React;
const html = htm.bind(React.createElement);

const TOKEN_KEY = "personalos_token";

async function apiFetch(path, options = {}, token = null) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { detail: text };
  }
  if (!res.ok) {
    const err = new Error(data?.detail || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function formatDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function masteryColor(status) {
  if (status === "strong") return "var(--strong)";
  if (status === "needs_improvement") return "var(--improve)";
  return "var(--gap)";
}

function ScoreTrajectoryChart({ history }) {
  if (!history || history.length === 0) {
    return html`<div class="muted small">Complete a diagnostic quiz to plot your score trajectory over time.</div>`;
  }
  const width = 520;
  const height = 160;
  const padX = 36;
  const padY = 22;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const points = history.map((item, idx) => {
    const x = history.length === 1 ? padX + plotW / 2 : padX + (idx / (history.length - 1)) * plotW;
    const y = padY + plotH - (Math.max(0, Math.min(100, item.score_percent)) / 100) * plotH;
    return { x, y, item, idx };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(" ");

  return html`
    <svg viewBox="0 0 ${width} ${height}" style=${{ width: "100%", maxWidth: "560px", height: "auto", display: "block" }}>
      ${[0, 50, 80, 100].map((tick) => {
        const y = padY + plotH - (tick / 100) * plotH;
        return html`
          <g key=${tick}>
            <line x1=${padX} y1=${y} x2=${width - padX} y2=${y} stroke="#e6ecf5" stroke-dasharray=${tick === 80 ? "4 3" : "0"} />
            <text x=${padX - 8} y=${y + 4} text-anchor="end" font-size="10" fill="#6b7a90">${tick}%</text>
          </g>
        `;
      })}
      ${points.length > 1 &&
      html`<polyline fill="none" stroke="var(--primary)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points=${polyline} />`}
      ${points.map(
        ({ x, y, item, idx }) => html`
          <g key=${item.id}>
            <circle
              cx=${x}
              cy=${y}
              r="6"
              fill=${item.assessment_type === "follow_up" ? "var(--strong)" : "var(--primary)"}
              stroke="#fff"
              stroke-width="2"
            />
            <text x=${x} y=${y - 10} text-anchor="middle" font-size="11" font-weight="700" fill="#142033">
              ${item.score_percent}%
            </text>
            <text x=${x} y=${height - 4} text-anchor="middle" font-size="10" fill="#5a6b84">
              #${idx + 1} ${item.assessment_type === "follow_up" ? "Follow-up" : "Diagnostic"}
            </text>
          </g>
        `
      )}
    </svg>
  `;
}

function ResourceCard({ rec, onToggleComplete }) {
  const typeIcons = { video: "Video", article: "Article", tutorial: "Tutorial", notes: "Study Notes" };
  return html`
    <div class="card" style=${{ padding: "16px", boxShadow: "none", background: "#fcfdff" }}>
      <div class="row-between">
        <div style=${{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          <span class="badge badge-neutral">${typeIcons[rec.resource_type] || rec.resource_type}</span>
          <span class="badge badge-neutral">${rec.difficulty_level}</span>
          <span class="badge badge-neutral">${rec.estimated_minutes} min</span>
          <span class="muted small">Source: <strong>${rec.source}</strong></span>
        </div>
        <span class="badge badge-approved">Teacher Reviewed</span>
      </div>
      <h4 style=${{ margin: "10px 0 4px" }}>${rec.title}</h4>
      <p class="muted small" style=${{ margin: "0 0 8px" }}>${rec.summary}</p>
      <div class="reason-box">
        <strong>Why recommended:</strong> ${rec.recommendation_reason}
      </div>
      <div class="row-between" style=${{ marginTop: "12px" }}>
        <a href=${rec.resource_link} target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">
          Open Resource ↗
        </a>
        ${onToggleComplete &&
        html`
          <button
            type="button"
            class=${`checkbox-pill ${rec.is_completed ? "done" : ""}`}
            onClick=${() => onToggleComplete(rec.resource_id, !rec.is_completed)}
          >
            <span>${rec.is_completed ? "✓ Completed" : "Mark as Completed"}</span>
          </button>
        `}
      </div>
    </div>
  `;
}

function AssessmentReportView({ result, onToggleComplete, onGoLearningPath, onRetakeFollowUp }) {
  const [showAnswers, setShowAnswers] = useState(false);
  const gapItems = result.gap_report.filter((g) => g.mastery_status !== "strong");

  return html`
    <div class="stack">
      <div class="card">
        <div class="row-between">
          <div>
            <span class="badge badge-neutral" style=${{ marginBottom: "8px" }}>
              ${result.assessment_type === "follow_up" ? "Follow-Up Reassessment Report" : "Diagnostic Knowledge-Gap Report"}
            </span>
            <h2 style=${{ margin: "4px 0" }}>
              Score: ${result.score_percent}% (${result.correct_count} / ${result.total_questions} correct)
            </h2>
            <p class="muted small" style=${{ margin: 0 }}>
              Evaluated at concept level across ${result.gap_report.length} learning outcome(s).
            </p>
          </div>
          <div style=${{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            ${gapItems.length > 0 &&
            onGoLearningPath &&
            html`<button class="btn btn-primary" onClick=${onGoLearningPath}>Open Personalized Learning Path →</button>`}
            ${gapItems.length > 0 &&
            onRetakeFollowUp &&
            html`<button class="btn btn-secondary" onClick=${onRetakeFollowUp}>Take Follow-Up Quiz</button>`}
          </div>
        </div>
      </div>

      <div class="card">
        <h3 style=${{ marginTop: 0 }}>Concept-Level Understanding Breakdown</h3>
        <div class="grid-2">
          ${result.gap_report.map(
            (g) => html`
              <div key=${g.outcome_id} class="card" style=${{ padding: "14px", boxShadow: "none" }}>
                <div class="row-between">
                  <strong>${g.outcome_code}: ${g.outcome_title}</strong>
                  <span class=${`badge badge-${g.mastery_status}`}>${g.mastery_label}</span>
                </div>
                <div class="muted small" style=${{ margin: "4px 0 8px" }}>
                  Topic: ${g.topic_name} • ${g.correct_count}/${g.total_count} correct (${g.accuracy_percent}%)
                </div>
                <div class="progress-track">
                  <div
                    class="progress-fill"
                    style=${{ width: `${g.accuracy_percent}%`, background: masteryColor(g.mastery_status) }}
                  ></div>
                </div>
              </div>
            `
          )}
        </div>
      </div>

      ${result.recommendations.length > 0
        ? html`
            <div class="card">
              <h3 style=${{ marginTop: 0 }}>Recommended Reviewed Resources (${result.recommendations.length})</h3>
              <p class="muted small" style=${{ marginTop: "-6px" }}>
                Every recommendation is mapped directly to an identified knowledge gap and approved by a teacher.
              </p>
              <div class="stack">
                ${result.recommendations.map(
                  (rec) => html`
                    <${ResourceCard}
                      key=${`${rec.outcome_id}-${rec.resource_id}`}
                      rec=${rec}
                      onToggleComplete=${onToggleComplete}
                    />
                  `
                )}
              </div>
            </div>
          `
        : html`
            <div class="alert alert-success">
              <strong>Great work!</strong> No knowledge gaps detected in this assessment — every evaluated learning outcome is at Strong understanding.
            </div>
          `}

      <div class="card">
        <div class="row-between">
          <h3 style=${{ margin: 0 }}>Question-by-Question Review (${result.question_feedback.length})</h3>
          <button class="btn btn-secondary btn-sm" onClick=${() => setShowAnswers((s) => !s)}>
            ${showAnswers ? "Hide Solutions" : "Show Solutions & Explanations"}
          </button>
        </div>
        ${showAnswers &&
        html`
          <div class="stack" style=${{ marginTop: "14px" }}>
            ${result.question_feedback.map(
              (qf, idx) => html`
                <div key=${qf.question_id} style=${{ padding: "12px", border: "1px solid var(--border)", borderRadius: "10px" }}>
                  <div class="row-between">
                    <strong>Q${idx + 1}. ${qf.question_text}</strong>
                    <span class=${`badge ${qf.is_correct ? "badge-strong" : "badge-not_understood"}`}>
                      ${qf.is_correct ? "Correct" : "Needs Review"}
                    </span>
                  </div>
                  <div class="small muted" style=${{ marginTop: "4px" }}>
                    Outcome: <strong>${qf.outcome_code}</strong> (${qf.outcome_title})
                  </div>
                  <div class="small" style=${{ marginTop: "6px" }}>
                    Your answer: <strong>${qf.selected_option}</strong> • Correct answer: <strong>${qf.correct_option}</strong>
                  </div>
                  <div class="small muted" style=${{ marginTop: "4px" }}>${qf.explanation}</div>
                </div>
              `
            )}
          </div>
        `}
      </div>
    </div>
  `;
}

function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("student");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const body = mode === "login" ? { email, password } : { name, email, password, role };
      const data = await apiFetch(endpoint, { method: "POST", body: JSON.stringify(body) });
      onAuthenticated(data.access_token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function quickLogin(demoEmail, demoPassword) {
    setError("");
    setLoading(true);
    try {
      const data = await apiFetch("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: demoEmail, password: demoPassword }),
      });
      onAuthenticated(data.access_token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return html`
    <div class="auth-page">
      <div class="auth-card">
        <div class="brand" style=${{ marginBottom: "18px" }}>
          <div class="brand-mark">PL</div>
          <div>
            <div class="brand-title">Personalized Learning OS</div>
            <div class="brand-sub">Adaptive Foundational Algebra MVP</div>
          </div>
        </div>

        <p class="muted small" style=${{ marginTop: 0 }}>
          Diagnose concept-level gaps, study teacher-approved resources in foundational order, and verify growth with follow-up reassessments.
        </p>

        <div class="nav-tabs" style=${{ marginBottom: "18px" }}>
          <button type="button" class=${`nav-btn ${mode === "login" ? "active" : ""}`} onClick=${() => setMode("login")}>
            Sign In
          </button>
          <button type="button" class=${`nav-btn ${mode === "register" ? "active" : ""}`} onClick=${() => setMode("register")}>
            Create Account
          </button>
        </div>

        ${error && html`<div class="alert alert-error" style=${{ marginBottom: "14px" }}>${error}</div>`}

        <form onSubmit=${handleSubmit}>
          ${mode === "register" &&
          html`
            <div class="field">
              <label>Full Name</label>
              <input class="input" required value=${name} onInput=${(e) => setName(e.target.value)} placeholder="e.g. Maya Patel" />
            </div>
          `}
          <div class="field">
            <label>Email</label>
            <input class="input" type="email" required value=${email} onInput=${(e) => setEmail(e.target.value)} placeholder="you@school.edu" />
          </div>
          <div class="field">
            <label>Password</label>
            <input class="input" type="password" required minLength="6" value=${password} onInput=${(e) => setPassword(e.target.value)} placeholder="At least 6 characters" />
          </div>
          ${mode === "register" &&
          html`
            <div class="field">
              <label>Role</label>
              <select class="select" value=${role} onChange=${(e) => setRole(e.target.value)}>
                <option value="student">Student</option>
                <option value="teacher">Teacher / Mentor</option>
              </select>
            </div>
          `}
          <button class="btn btn-primary" style=${{ width: "100%", marginTop: "6px" }} disabled=${loading}>
            ${loading ? "Please wait..." : mode === "login" ? "Sign In" : "Register & Enter"}
          </button>
        </form>

        <div style=${{ borderTop: "1px solid var(--border)", marginTop: "20px", paddingTop: "16px" }}>
          <div class="small muted" style=${{ fontWeight: 600, marginBottom: "10px" }}>Quick Demo Sign-In (MVP Pilot Accounts):</div>
          <div style=${{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              style=${{ flex: 1 }}
              disabled=${loading}
              onClick=${() => quickLogin("student@personalos.edu", "student123")}
            >
              Demo Student
            </button>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              style=${{ flex: 1 }}
              disabled=${loading}
              onClick=${() => quickLogin("teacher@personalos.edu", "teacher123")}
            >
              Demo Teacher
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function StudentWorkspace({ token, user, onUnauthorized }) {
  const [tab, setTab] = useState("dashboard");
  const [subjects, setSubjects] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [learningPath, setLearningPath] = useState(null);
  const [history, setHistory] = useState([]);
  const [selectedAssessment, setSelectedAssessment] = useState(null);

  // Quiz state
  const [quizType, setQuizType] = useState("diagnostic");
  const [quizTopicId, setQuizTopicId] = useState("");
  const [activeQuiz, setActiveQuiz] = useState(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState({});
  const [quizResult, setQuizResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadStudentData = useCallback(async () => {
    try {
      const [subs, dash, path, hist] = await Promise.all([
        apiFetch("/api/subjects", {}, token),
        apiFetch("/api/dashboard", {}, token),
        apiFetch("/api/learning-path", {}, token),
        apiFetch("/api/assessments/history", {}, token),
      ]);
      setSubjects(subs);
      setDashboard(dash);
      setLearningPath(path);
      setHistory(hist);
    } catch (err) {
      if (err.status === 401 && onUnauthorized) {
        onUnauthorized();
        return;
      }
      setError(err.message);
    }
  }, [token, onUnauthorized]);

  useEffect(() => {
    loadStudentData();
  }, [loadStudentData]);

  const subject = subjects[0];

  async function startQuiz(typeOverride = null, topicOverride = null) {
    setError("");
    setBusy(true);
    setQuizResult(null);
    const chosenType = typeOverride || quizType;
    const chosenTopic = topicOverride !== null ? topicOverride : quizTopicId;
    const params = new URLSearchParams({ assessment_type: chosenType });
    if (subject) params.set("subject_id", String(subject.id));
    if (chosenTopic) params.set("topic_id", String(chosenTopic));

    try {
      const data = await apiFetch(`/api/assessments/quiz?${params.toString()}`, {}, token);
      setQuizType(chosenType);
      setActiveQuiz(data);
      setCurrentIdx(0);
      setAnswers({});
      setTab("quiz");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitQuiz() {
    if (!activeQuiz) return;
    const unanswered = activeQuiz.questions.filter((q) => !answers[q.id]);
    if (unanswered.length > 0) {
      setError(`Please answer all questions (${unanswered.length} remaining).`);
      return;
    }
    setError("");
    setBusy(true);
    try {
      const payload = {
        subject_id: activeQuiz.subject_id,
        topic_id: activeQuiz.topic_id,
        assessment_type: activeQuiz.assessment_type,
        answers: activeQuiz.questions.map((q) => ({
          question_id: q.id,
          selected_option: answers[q.id],
        })),
      };
      const result = await apiFetch("/api/assessments/submit", { method: "POST", body: JSON.stringify(payload) }, token);
      setQuizResult(result);
      setActiveQuiz(null);
      await loadStudentData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleResource(resourceId, completed) {
    try {
      await apiFetch(
        `/api/resources/${resourceId}/complete`,
        { method: "POST", body: JSON.stringify({ completed }) },
        token
      );
      if (quizResult) {
        setQuizResult((prev) => ({
          ...prev,
          recommendations: prev.recommendations.map((r) =>
            r.resource_id === resourceId ? { ...r, is_completed: completed } : r
          ),
        }));
      }
      await loadStudentData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function inspectHistoryItem(id) {
    setError("");
    try {
      const detail = await apiFetch(`/api/assessments/${id}`, {}, token);
      setSelectedAssessment(detail);
    } catch (err) {
      setError(err.message);
    }
  }

  const currentQuestion = activeQuiz?.questions?.[currentIdx];

  return html`
    <div class="stack">
      <div class="nav-tabs">
        <button class=${`nav-btn ${tab === "dashboard" ? "active" : ""}`} onClick=${() => setTab("dashboard")}>
          Progress Dashboard
        </button>
        <button class=${`nav-btn ${tab === "quiz" ? "active" : ""}`} onClick=${() => setTab("quiz")}>
          Diagnostic & Reassessment
        </button>
        <button class=${`nav-btn ${tab === "path" ? "active" : ""}`} onClick=${() => setTab("path")}>
          Personalized Learning Path
          ${learningPath?.steps?.length ? ` (${learningPath.steps.length})` : ""}
        </button>
        <button class=${`nav-btn ${tab === "history" ? "active" : ""}`} onClick=${() => { setSelectedAssessment(null); setTab("history"); }}>
          Assessment History (${history.length})
        </button>
      </div>

      ${error && html`<div class="alert alert-error">${error}</div>`}

      ${tab === "dashboard" &&
      dashboard &&
      html`
        <div class="stack">
          <div class="card" style=${{ background: "linear-gradient(120deg, #ffffff 0%, #f1f5ff 100%)" }}>
            <div class="row-between">
              <div>
                <div class="small muted" style=${{ fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  ${dashboard.subject_name}
                </div>
                <h1 style=${{ margin: "6px 0 4px", fontSize: "24px" }}>Welcome back, ${user.name}</h1>
                <p class="muted" style=${{ margin: 0 }}>
                  ${dashboard.unassessed_count === dashboard.total_outcomes
                    ? "Start with a short diagnostic quiz to map your strengths and uncover concept gaps."
                    : `Assessed ${dashboard.total_outcomes - dashboard.unassessed_count} of ${dashboard.total_outcomes} foundational algebra learning outcomes.`}
                </p>
              </div>
              <div style=${{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <button class="btn btn-primary" onClick=${() => startQuiz("diagnostic", "")}>
                  ${history.length === 0 ? "Start Diagnostic Quiz" : "Retake Diagnostic"}
                </button>
                ${(dashboard.needs_improvement_count + dashboard.not_understood_count > 0) &&
                html`
                  <button class="btn btn-success" onClick=${() => startQuiz("follow_up", "")}>
                    Take Follow-Up Assessment
                  </button>
                `}
              </div>
            </div>
          </div>

          <div class="grid-4">
            <div class="card">
              <div class="kpi-label">Overall Subject Progress</div>
              <div class="kpi-value" style=${{ color: "var(--primary)" }}>${dashboard.overall_progress_percent}%</div>
              <div class="progress-track" style=${{ marginTop: "8px" }}>
                <div class="progress-fill" style=${{ width: `${dashboard.overall_progress_percent}%`, background: "var(--primary)" }}></div>
              </div>
            </div>
            <div class="card">
              <div class="kpi-label">Strong Understanding</div>
              <div class="kpi-value" style=${{ color: "var(--strong)" }}>${dashboard.strong_count}</div>
              <div class="kpi-sub">of ${dashboard.total_outcomes} learning outcomes</div>
            </div>
            <div class="card">
              <div class="kpi-label">Gaps Requiring Revision</div>
              <div class="kpi-value" style=${{ color: "var(--improve)" }}>
                ${dashboard.needs_improvement_count + dashboard.not_understood_count}
              </div>
              <div class="kpi-sub">
                ${dashboard.needs_improvement_count} needs improvement · ${dashboard.not_understood_count} not yet understood
              </div>
            </div>
            <div class="card">
              <div class="kpi-label">Completed Resources</div>
              <div class="kpi-value">${dashboard.completed_resources_count}</div>
              <div class="kpi-sub">
                ${dashboard.total_recommended_resources_count > 0
                  ? `${dashboard.total_recommended_resources_count} active gap resource(s) assigned`
                  : "Complete diagnostic to unlock tailored resources"}
              </div>
            </div>
          </div>

          <div class="grid-2">
            <div class="card">
              <h3 style=${{ marginTop: 0 }}>Assessment Scores Over Time</h3>
              <${ScoreTrajectoryChart} history=${dashboard.assessment_history} />
            </div>

            <div class="card">
              <div class="row-between" style=${{ marginBottom: "10px" }}>
                <h3 style=${{ margin: 0 }}>Concepts Requiring Revision</h3>
                ${dashboard.revision_highlights.length > 0 &&
                html`<button class="btn btn-secondary btn-sm" onClick=${() => setTab("path")}>Go to Learning Path →</button>`}
              </div>
              ${dashboard.revision_highlights.length === 0
                ? html`<p class="muted small">No revision highlights yet. ${history.length === 0 ? "Take a diagnostic quiz to identify concepts to focus on." : "All assessed outcomes are currently Strong!"}</p>`
                : html`
                    <div class="stack" style=${{ gap: "10px" }}>
                      ${dashboard.revision_highlights.map(
                        (item) => html`
                          <div key=${item.outcome_id} style=${{ padding: "10px 12px", borderRadius: "10px", background: "var(--surface-muted)" }}>
                            <div class="row-between">
                              <strong>${item.outcome_code}: ${item.outcome_title}</strong>
                              <span class=${`badge badge-${item.mastery_status}`}>${item.mastery_label}</span>
                            </div>
                            <div class="small muted">${item.topic_name} • Latest accuracy: ${item.accuracy_percent}%</div>
                          </div>
                        `
                      )}
                    </div>
                  `}
            </div>
          </div>

          <div class="card">
            <h3 style=${{ marginTop: 0 }}>Learning-Outcome Mastery Map</h3>
            ${dashboard.outcome_progress.length === 0
              ? html`<p class="muted small">Complete a diagnostic assessment to see mastery across each algebra learning outcome.</p>`
              : html`
                  <div class="grid-2">
                    ${dashboard.outcome_progress.map(
                      (o) => html`
                        <div key=${o.outcome_id} style=${{ border: "1px solid var(--border)", borderRadius: "10px", padding: "12px" }}>
                          <div class="row-between">
                            <strong>${o.outcome_code} · ${o.outcome_title}</strong>
                            <span class=${`badge badge-${o.mastery_status}`}>${o.mastery_label}</span>
                          </div>
                          <div class="small muted" style=${{ margin: "4px 0 8px" }}>${o.outcome_description}</div>
                          <div class="progress-track">
                            <div class="progress-fill" style=${{ width: `${o.accuracy_percent}%`, background: masteryColor(o.mastery_status) }}></div>
                          </div>
                          <div class="small muted" style=${{ marginTop: "6px" }}>Mastery: ${o.accuracy_percent}%</div>
                        </div>
                      `
                    )}
                  </div>
                `}
          </div>
        </div>
      `}

      ${tab === "quiz" &&
      html`
        <div class="stack">
          ${!activeQuiz &&
          !quizResult &&
          html`
            <div class="card">
              <h2 style=${{ marginTop: 0 }}>Start an Assessment</h2>
              <p class="muted">
                Choose a full-subject diagnostic to map all 8 Foundational Algebra learning outcomes, focus on a single topic, or take a targeted follow-up reassessment on your gaps.
              </p>
              <div class="grid-2" style=${{ marginTop: "14px" }}>
                <div class="field">
                  <label>Assessment Mode</label>
                  <select class="select" value=${quizType} onChange=${(e) => setQuizType(e.target.value)}>
                    <option value="diagnostic">Diagnostic Assessment (Evaluate Knowledge)</option>
                    <option value="follow_up">Follow-Up Reassessment (Verify Gap Improvement)</option>
                  </select>
                </div>
                <div class="field">
                  <label>Topic Scope (${subject?.name || "Foundational Algebra"})</label>
                  <select class="select" value=${quizTopicId} onChange=${(e) => setQuizTopicId(e.target.value)}>
                    <option value="">All Topics — Complete Subject Assessment</option>
                    ${subject?.topics?.map(
                      (t) => html`<option key=${t.id} value=${String(t.id)}>${t.sequence_order}. ${t.name}</option>`
                    )}
                  </select>
                </div>
              </div>
              <button class="btn btn-primary" disabled=${busy} onClick=${() => startQuiz()}>
                ${busy ? "Loading Questions..." : "Launch Assessment"}
              </button>
            </div>
          `}

          ${activeQuiz &&
          currentQuestion &&
          html`
            <div class="card">
              <div class="row-between">
                <div>
                  <span class="badge badge-neutral">
                    ${activeQuiz.assessment_type === "follow_up" ? "Follow-Up Reassessment" : "Diagnostic Quiz"}
                  </span>
                  <span class="badge badge-neutral" style=${{ marginLeft: "6px" }}>
                    ${currentQuestion.outcome_code} · ${currentQuestion.topic_name}
                  </span>
                </div>
                <span class="small muted">
                  Question ${currentIdx + 1} of ${activeQuiz.questions.length}
                </span>
              </div>

              <div class="progress-track" style=${{ margin: "14px 0 18px" }}>
                <div
                  class="progress-fill"
                  style=${{
                    width: `${((currentIdx + 1) / activeQuiz.questions.length) * 100}%`,
                    background: "var(--primary)",
                  }}
                ></div>
              </div>

              <h2 style=${{ margin: "0 0 6px", fontSize: "20px" }}>${currentQuestion.question_text}</h2>
              <div class="small muted">Mapped Learning Outcome: ${currentQuestion.outcome_title}</div>

              <div class="option-list">
                ${currentQuestion.options.map((opt, idx) => {
                  const selected = answers[currentQuestion.id] === opt;
                  const letter = String.fromCharCode(65 + idx);
                  return html`
                    <button
                      type="button"
                      key=${opt}
                      class=${`option-item ${selected ? "selected" : ""}`}
                      onClick=${() => setAnswers((prev) => ({ ...prev, [currentQuestion.id]: opt }))}
                    >
                      <span class="option-letter">${letter}</span>
                      <span>${opt}</span>
                    </button>
                  `;
                })}
              </div>

              <div class="row-between" style=${{ marginTop: "22px" }}>
                <div style=${{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    class="btn btn-secondary"
                    disabled=${currentIdx === 0}
                    onClick=${() => setCurrentIdx((i) => i - 1)}
                  >
                    ← Previous
                  </button>
                  <button
                    type="button"
                    class="btn btn-secondary"
                    onClick=${() => setActiveQuiz(null)}
                  >
                    Cancel
                  </button>
                </div>
                <div style=${{ display: "flex", gap: "8px" }}>
                  ${currentIdx < activeQuiz.questions.length - 1
                    ? html`
                        <button type="button" class="btn btn-primary" onClick=${() => setCurrentIdx((i) => i + 1)}>
                          Next Question →
                        </button>
                      `
                    : html`
                        <button type="button" class="btn btn-success" disabled=${busy} onClick=${submitQuiz}>
                          ${busy ? "Evaluating..." : "Submit Assessment"}
                        </button>
                      `}
                </div>
              </div>

              <div style=${{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "18px", paddingTop: "14px", borderTop: "1px solid var(--border)" }}>
                ${activeQuiz.questions.map(
                  (q, idx) => html`
                    <button
                      type="button"
                      key=${q.id}
                      class=${`btn btn-sm ${idx === currentIdx ? "btn-primary" : answers[q.id] ? "btn-success" : "btn-secondary"}`}
                      onClick=${() => setCurrentIdx(idx)}
                    >
                      ${idx + 1}
                    </button>
                  `
                )}
              </div>
            </div>
          `}

          ${quizResult &&
          html`
            <${AssessmentReportView}
              result=${quizResult}
              onToggleComplete=${handleToggleResource}
              onGoLearningPath=${() => setTab("path")}
              onRetakeFollowUp=${() => startQuiz("follow_up", "")}
            />
          `}
        </div>
      `}

      ${tab === "path" &&
      learningPath &&
      html`
        <div class="stack">
          <div class="card">
            <div class="row-between">
              <div>
                <h2 style=${{ margin: "0 0 4px" }}>Personalized Learning Path</h2>
                <p class="muted small" style=${{ margin: 0 }}>
                  Foundational concepts and prerequisites are sequenced first so you build mastery in the right order.
                </p>
              </div>
              ${learningPath.steps.length > 0 &&
              html`
                <button class="btn btn-success" onClick=${() => startQuiz("follow_up", "")}>
                  Take Follow-Up Reassessment →
                </button>
              `}
            </div>
          </div>

          ${!learningPath.has_diagnostic
            ? html`
                <div class="alert alert-info">
                  You haven't taken a diagnostic quiz yet.
                  <button class="btn btn-primary btn-sm" style=${{ marginLeft: "12px" }} onClick=${() => startQuiz("diagnostic", "")}>
                    Start Diagnostic Now
                  </button>
                </div>
              `
            : learningPath.steps.length === 0
            ? html`
                <div class="alert alert-success">
                  <strong>All assessed concepts mastered!</strong> You have no remaining knowledge gaps in your current learning path.
                </div>
              `
            : html`
                ${learningPath.needs_reassessment &&
                html`
                  <div class="alert alert-info">
                    <strong>Nice progress!</strong> You have completed recommended learning resources. Take a targeted follow-up assessment to verify your improvement.
                  </div>
                `}
                ${learningPath.steps.map(
                  (step) => html`
                    <div key=${step.outcome_id} class="card">
                      <div class="row-between">
                        <div>
                          <span class="badge badge-neutral">Step ${step.step_number}</span>
                          ${step.is_foundational && html`<span class="badge badge-approved" style=${{ marginLeft: "6px" }}>Foundational Priority</span>`}
                          ${step.prerequisite_outcome_code &&
                          html`<span class="badge badge-neutral" style=${{ marginLeft: "6px" }}>Builds on ${step.prerequisite_outcome_code}</span>`}
                          <h3 style=${{ margin: "8px 0 4px" }}>${step.outcome_code}: ${step.outcome_title}</h3>
                        </div>
                        <span class=${`badge badge-${step.mastery_status}`}>${step.mastery_label} (${step.accuracy_percent}%)</span>
                      </div>
                      <p class="muted small" style=${{ margin: "0 0 12px" }}>${step.priority_reason}</p>
                      <div class="stack" style=${{ gap: "12px" }}>
                        ${step.recommended_resources.map(
                          (rec) => html`<${ResourceCard} key=${rec.resource_id} rec=${rec} onToggleComplete=${handleToggleResource} />`
                        )}
                      </div>
                    </div>
                  `
                )}
              `}
        </div>
      `}

      ${tab === "history" &&
      html`
        <div class="stack">
          ${selectedAssessment
            ? html`
                <div>
                  <button class="btn btn-secondary btn-sm" style=${{ marginBottom: "12px" }} onClick=${() => setSelectedAssessment(null)}>
                    ← Back to Assessment History
                  </button>
                  <${AssessmentReportView}
                    result=${selectedAssessment}
                    onToggleComplete=${handleToggleResource}
                    onGoLearningPath=${() => setTab("path")}
                  />
                </div>
              `
            : html`
                <div class="card">
                  <h2 style=${{ marginTop: 0 }}>Assessment History</h2>
                  ${history.length === 0
                    ? html`<p class="muted">No assessments submitted yet.</p>`
                    : html`
                        <div class="table-wrap">
                          <table>
                            <thead>
                              <tr>
                                <th>Date</th>
                                <th>Type</th>
                                <th>Scope</th>
                                <th>Score</th>
                                <th>Action</th>
                              </tr>
                            </thead>
                            <tbody>
                              ${history.map(
                                (item) => html`
                                  <tr key=${item.id}>
                                    <td>${formatDate(item.created_at)}</td>
                                    <td>
                                      <span class=${`badge ${item.assessment_type === "follow_up" ? "badge-approved" : "badge-neutral"}`}>
                                        ${item.assessment_type === "follow_up" ? "Follow-up" : "Diagnostic"}
                                      </span>
                                    </td>
                                    <td>${item.topic_name || "Full Subject"}</td>
                                    <td><strong>${item.score_percent}%</strong> (${item.correct_count}/${item.total_questions})</td>
                                    <td>
                                      <button class="btn btn-secondary btn-sm" onClick=${() => inspectHistoryItem(item.id)}>
                                        View Gap Report
                                      </button>
                                    </td>
                                  </tr>
                                `
                              )}
                            </tbody>
                          </table>
                        </div>
                      `}
                </div>
              `}
        </div>
      `}
    </div>
  `;
}

function TeacherWorkspace({ token, onUnauthorized }) {
  const [tab, setTab] = useState("overview");
  const [overview, setOverview] = useState(null);
  const [students, setStudents] = useState([]);
  const [expandedStudentId, setExpandedStudentId] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [resources, setResources] = useState([]);
  const [outcomes, setOutcomes] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [resourceNotes, setResourceNotes] = useState({});
  const [questionDrafts, setQuestionDrafts] = useState({});

  // Add-question form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newOutcomeId, setNewOutcomeId] = useState("");
  const [newQuestionText, setNewQuestionText] = useState("");
  const [newOptions, setNewOptions] = useState(["", "", "", ""]);
  const [newCorrectIdx, setNewCorrectIdx] = useState(0);
  const [newExplanation, setNewExplanation] = useState("");
  const [newDifficulty, setNewDifficulty] = useState("foundational");
  const [newIsFollowUp, setNewIsFollowUp] = useState(false);

  // Generate-questions state
  const [showGenerator, setShowGenerator] = useState(false);
  const [genOutcomeId, setGenOutcomeId] = useState("");
  const [genCount, setGenCount] = useState(2);
  const [genDifficulty, setGenDifficulty] = useState("foundational");
  const [genIsFollowUp, setGenIsFollowUp] = useState(false);
  const [generatedDrafts, setGeneratedDrafts] = useState([]);
  const [busyAction, setBusyAction] = useState(false);

  const [banner, setBanner] = useState("");
  const [error, setError] = useState("");

  const loadTeacherData = useCallback(async () => {
    try {
      const [ov, stList, qs, rs, subs] = await Promise.all([
        apiFetch("/api/teacher/overview", {}, token),
        apiFetch("/api/teacher/students", {}, token),
        apiFetch("/api/teacher/questions", {}, token),
        apiFetch("/api/teacher/resources", {}, token),
        apiFetch("/api/subjects", {}, token),
      ]);
      setOverview(ov);
      setStudents(stList);
      setQuestions(qs);
      setResources(rs);
      const flatOutcomes = [];
      for (const s of subs) {
        for (const t of s.topics) {
          for (const o of t.outcomes) flatOutcomes.push(o);
        }
      }
      setOutcomes(flatOutcomes);
      if (flatOutcomes.length > 0) {
        setNewOutcomeId((prev) => prev || String(flatOutcomes[0].id));
        setGenOutcomeId((prev) => prev || String(flatOutcomes[0].id));
      }
    } catch (err) {
      if (err.status === 401 && onUnauthorized) {
        onUnauthorized();
        return;
      }
      setError(err.message);
    }
  }, [token, onUnauthorized]);

  useEffect(() => {
    loadTeacherData();
  }, [loadTeacherData]);

  async function handleResourceReview(resourceId, newStatus) {
    setError("");
    setBanner("");
    try {
      const feedback = resourceNotes[resourceId] ?? "";
      await apiFetch(
        `/api/teacher/resources/${resourceId}/review`,
        {
          method: "PATCH",
          body: JSON.stringify({ review_status: newStatus, teacher_feedback: feedback }),
        },
        token
      );
      setBanner(`Resource #${resourceId} marked as ${newStatus}.`);
      await loadTeacherData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleQuestionReview(q, reviewStatus) {
    setError("");
    setBanner("");
    const draft = questionDrafts[q.id] || {};
    const reassignId = draft.outcomeId && Number(draft.outcomeId) !== q.outcome_id ? Number(draft.outcomeId) : null;
    try {
      await apiFetch(
        `/api/teacher/questions/${q.id}/review`,
        {
          method: "POST",
          body: JSON.stringify({
            status: reviewStatus,
            feedback: draft.feedback || "",
            reassign_outcome_id: reassignId,
          }),
        },
        token
      );
      setBanner(`Saved mapping review for Question #${q.id}.`);
      await loadTeacherData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCreateQuestion(e) {
    e.preventDefault();
    setError("");
    setBanner("");
    const trimmedOpts = newOptions.map((o) => o.trim()).filter(Boolean);
    const chosenCorrect = (newOptions[newCorrectIdx] || "").trim();
    if (trimmedOpts.length < 2) {
      setError("Please fill in at least 2 distinct answer options.");
      return;
    }
    if (!chosenCorrect) {
      setError("The selected correct answer option cannot be empty.");
      return;
    }
    setBusyAction(true);
    try {
      const created = await apiFetch(
        "/api/teacher/questions",
        {
          method: "POST",
          body: JSON.stringify({
            outcome_id: Number(newOutcomeId),
            question_text: newQuestionText,
            options: trimmedOpts,
            correct_option: chosenCorrect,
            explanation: newExplanation,
            difficulty: newDifficulty,
            is_follow_up: newIsFollowUp,
          }),
        },
        token
      );
      setBanner(`Added Question #${created.id} to ${created.outcome_code}.`);
      setNewQuestionText("");
      setNewOptions(["", "", "", ""]);
      setNewCorrectIdx(0);
      setNewExplanation("");
      setShowAddForm(false);
      await loadTeacherData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleGenerateQuestions(e) {
    e.preventDefault();
    setError("");
    setBanner("");
    setBusyAction(true);
    try {
      const drafts = await apiFetch(
        "/api/teacher/questions/generate",
        {
          method: "POST",
          body: JSON.stringify({
            outcome_id: Number(genOutcomeId),
            count: Number(genCount),
            difficulty: genDifficulty,
            is_follow_up: genIsFollowUp,
            use_ai: true,
          }),
        },
        token
      );
      setGeneratedDrafts(drafts);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSaveGeneratedDraft(draftIdx) {
    const draft = generatedDrafts[draftIdx];
    if (!draft) return;
    setError("");
    setBanner("");
    setBusyAction(true);
    try {
      const created = await apiFetch(
        "/api/teacher/questions",
        {
          method: "POST",
          body: JSON.stringify({
            outcome_id: draft.outcome_id,
            question_text: draft.question_text,
            options: draft.options,
            correct_option: draft.correct_option,
            explanation: draft.explanation,
            difficulty: draft.difficulty,
            is_follow_up: draft.is_follow_up,
          }),
        },
        token
      );
      setGeneratedDrafts((prev) => prev.filter((_, i) => i !== draftIdx));
      setBanner(`Saved generated Question #${created.id} to ${created.outcome_code}.`);
      await loadTeacherData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSaveAllGenerated() {
    if (generatedDrafts.length === 0) return;
    setError("");
    setBanner("");
    setBusyAction(true);
    try {
      for (const draft of generatedDrafts) {
        await apiFetch(
          "/api/teacher/questions",
          {
            method: "POST",
            body: JSON.stringify({
              outcome_id: draft.outcome_id,
              question_text: draft.question_text,
              options: draft.options,
              correct_option: draft.correct_option,
              explanation: draft.explanation,
              difficulty: draft.difficulty,
              is_follow_up: draft.is_follow_up,
            }),
          },
          token
        );
      }
      const savedCount = generatedDrafts.length;
      setGeneratedDrafts([]);
      setBanner(`Saved ${savedCount} generated question(s) to the question bank.`);
      await loadTeacherData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction(false);
    }
  }

  const filteredResources = useMemo(() => {
    if (statusFilter === "all") return resources;
    return resources.filter((r) => r.review_status === statusFilter);
  }, [resources, statusFilter]);

  return html`
    <div class="stack">
      <div class="nav-tabs">
        <button class=${`nav-btn ${tab === "overview" ? "active" : ""}`} onClick=${() => setTab("overview")}>
          Overview & Concept Gaps
        </button>
        <button class=${`nav-btn ${tab === "students" ? "active" : ""}`} onClick=${() => setTab("students")}>
          Student Performances (${students.length})
        </button>
        <button class=${`nav-btn ${tab === "mappings" ? "active" : ""}`} onClick=${() => setTab("mappings")}>
          Questions & Generator (${questions.length})
        </button>
        <button class=${`nav-btn ${tab === "resources" ? "active" : ""}`} onClick=${() => setTab("resources")}>
          Resource Review Queue
          ${overview?.pending_resources ? ` (${overview.pending_resources} pending)` : ""}
        </button>
      </div>

      ${error && html`<div class="alert alert-error">${error}</div>`}
      ${banner && html`<div class="alert alert-success">${banner}</div>`}

      ${tab === "overview" &&
      overview &&
      html`
        <div class="stack">
          <div class="grid-4">
            <div class="card">
              <div class="kpi-label">Registered Students</div>
              <div class="kpi-value">${overview.total_students}</div>
            </div>
            <div class="card">
              <div class="kpi-label">Submitted Assessments</div>
              <div class="kpi-value">${overview.total_assessments}</div>
            </div>
            <div class="card">
              <div class="kpi-label">Approved Resources</div>
              <div class="kpi-value" style=${{ color: "var(--strong)" }}>${overview.approved_resources}</div>
              <div class="kpi-sub">${overview.pending_resources} awaiting review</div>
            </div>
            <div class="card">
              <div class="kpi-label">Flagged Question Mappings</div>
              <div class="kpi-value" style=${{ color: overview.flagged_questions > 0 ? "var(--gap)" : "var(--text)" }}>
                ${overview.flagged_questions}
              </div>
            </div>
          </div>

          <div class="card">
            <h3 style=${{ marginTop: 0 }}>Concept-Wise Student Difficulty Report</h3>
            <p class="muted small" style=${{ marginTop: "-6px" }}>
              Monitor which Foundational Algebra learning outcomes produce the most student knowledge gaps.
            </p>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Outcome</th>
                    <th>Topic</th>
                    <th>Assessed Students</th>
                    <th>Avg Mastery</th>
                    <th>Students with Gap</th>
                  </tr>
                </thead>
                <tbody>
                  ${overview.outcome_difficulties.map(
                    (row) => html`
                      <tr key=${row.outcome_id}>
                        <td><strong>${row.outcome_code}</strong> · ${row.outcome_title}</td>
                        <td class="muted">${row.topic_name}</td>
                        <td>${row.assessed_students}</td>
                        <td>${row.assessed_students > 0 ? `${row.average_accuracy_percent}%` : "—"}</td>
                        <td>
                          ${row.gap_students_count > 0
                            ? html`<span class="badge badge-needs_improvement">${row.gap_students_count} student(s)</span>`
                            : html`<span class="muted">0</span>`}
                        </td>
                      </tr>
                    `
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `}

      ${tab === "students" &&
      html`
        <div class="stack">
          <div class="card">
            <h2 style=${{ margin: "0 0 4px" }}>Student Test Performances</h2>
            <p class="muted small" style=${{ margin: 0 }}>
              View every registered student, their test scores over diagnostic and follow-up assessments, and their current concept mastery summary.
            </p>
          </div>

          ${students.length === 0
            ? html`<div class="card"><p class="muted">No students registered yet.</p></div>`
            : html`
                <div class="card">
                  <div class="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Student Name</th>
                          <th>Tests Taken</th>
                          <th>Latest Score</th>
                          <th>Average Score</th>
                          <th>Outcome Mastery</th>
                          <th>Test History</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${students.map(
                          (st) => html`
                            <tr key=${st.student_id}>
                              <td>
                                <strong>${st.student_name}</strong>
                                <div class="small muted">${st.student_email}</div>
                              </td>
                              <td>${st.assessments_count}</td>
                              <td>
                                ${st.latest_score_percent !== null
                                  ? html`<strong>${st.latest_score_percent}%</strong>`
                                  : html`<span class="muted">Not tested</span>`}
                              </td>
                              <td>
                                ${st.average_score_percent !== null ? `${st.average_score_percent}%` : "—"}
                              </td>
                              <td>
                                <div style=${{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                                  <span class="badge badge-strong">${st.strong_count} Strong</span>
                                  <span class="badge badge-needs_improvement">${st.needs_improvement_count} Improve</span>
                                  <span class="badge badge-not_understood">${st.not_understood_count} Gap</span>
                                </div>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  class="btn btn-secondary btn-sm"
                                  disabled=${st.assessments_count === 0}
                                  onClick=${() =>
                                    setExpandedStudentId((prev) => (prev === st.student_id ? null : st.student_id))
                                  }
                                >
                                  ${expandedStudentId === st.student_id ? "Hide Tests" : "View Tests"}
                                </button>
                              </td>
                            </tr>
                          `
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              `}

          ${expandedStudentId !== null &&
          (() => {
            const selected = students.find((s) => s.student_id === expandedStudentId);
            if (!selected) return null;
            return html`
              <div class="card">
                <div class="row-between" style=${{ marginBottom: "12px" }}>
                  <div>
                    <h3 style=${{ margin: 0 }}>${selected.student_name} — Performance Over Tests</h3>
                    <div class="small muted">${selected.student_email} · ${selected.assessments_count} test(s) completed</div>
                  </div>
                  <button class="btn btn-secondary btn-sm" onClick=${() => setExpandedStudentId(null)}>Close</button>
                </div>
                <div style=${{ marginBottom: "16px" }}>
                  <${ScoreTrajectoryChart} history=${selected.assessments} />
                </div>
                <div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Test Type</th>
                        <th>Scope</th>
                        <th>Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${selected.assessments.map(
                        (a) => html`
                          <tr key=${a.id}>
                            <td>${formatDate(a.created_at)}</td>
                            <td>
                              <span class=${`badge ${a.assessment_type === "follow_up" ? "badge-approved" : "badge-neutral"}`}>
                                ${a.assessment_type === "follow_up" ? "Follow-Up" : "Diagnostic"}
                              </span>
                            </td>
                            <td>${a.topic_name}</td>
                            <td><strong>${a.score_percent}%</strong> (${a.correct_count}/${a.total_questions})</td>
                          </tr>
                        `
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            `;
          })()}
        </div>
      `}

      ${tab === "resources" &&
      html`
        <div class="stack">
          <div class="card">
            <div class="row-between">
              <div>
                <h2 style=${{ margin: "0 0 4px" }}>Recommended Resource Review Queue</h2>
                <p class="muted small" style=${{ margin: 0 }}>
                  Only <strong>Approved</strong> resources are shown to students in personalized recommendations.
                </p>
              </div>
              <div style=${{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                ${["all", "pending", "approved", "rejected"].map(
                  (st) => html`
                    <button
                      key=${st}
                      class=${`btn btn-sm ${statusFilter === st ? "btn-primary" : "btn-secondary"}`}
                      onClick=${() => setStatusFilter(st)}
                    >
                      ${st.charAt(0).toUpperCase() + st.slice(1)}
                    </button>
                  `
                )}
              </div>
            </div>
          </div>

          ${filteredResources.map(
            (r) => html`
              <div key=${r.id} class="card">
                <div class="row-between">
                  <div>
                    <span class="badge badge-neutral">${r.outcome_code}: ${r.outcome_title}</span>
                    <span class="badge badge-neutral" style=${{ marginLeft: "6px" }}>${r.resource_type} · ${r.difficulty_level} · ${r.estimated_minutes} min</span>
                  </div>
                  <span class=${`badge badge-${r.review_status}`}>${r.review_status.toUpperCase()}</span>
                </div>
                <h3 style=${{ margin: "10px 0 4px" }}>${r.title}</h3>
                <p class="muted small" style=${{ margin: "0 0 8px" }}>
                  Source: <strong>${r.source}</strong> · <a href=${r.resource_link} target="_blank" rel="noopener noreferrer">Inspect Resource ↗</a>
                </p>
                <p class="small" style=${{ margin: "0 0 12px" }}>${r.summary}</p>
                <div class="field">
                  <label>Teacher Review Notes</label>
                  <input
                    class="input"
                    value=${resourceNotes[r.id] !== undefined ? resourceNotes[r.id] : r.teacher_feedback}
                    onInput=${(e) => setResourceNotes((prev) => ({ ...prev, [r.id]: e.target.value }))}
                    placeholder="Add review notes or justification..."
                  />
                </div>
                <div style=${{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                  <button class="btn btn-success btn-sm" onClick=${() => handleResourceReview(r.id, "approved")}>
                    Approve Resource
                  </button>
                  <button class="btn btn-danger btn-sm" onClick=${() => handleResourceReview(r.id, "rejected")}>
                    Reject Resource
                  </button>
                </div>
              </div>
            `
          )}
        </div>
      `}

      ${tab === "mappings" &&
      html`
        <div class="stack">
          <div class="card">
            <div class="row-between">
              <div>
                <h2 style=${{ margin: "0 0 4px" }}>Question Bank, Generator & Outcome Mappings</h2>
                <p class="muted small" style=${{ margin: 0 }}>
                  Add new questions manually, generate fresh algebra questions per outcome, or audit existing question-to-outcome mappings.
                </p>
              </div>
              <div style=${{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  class=${`btn btn-sm ${showAddForm ? "btn-primary" : "btn-secondary"}`}
                  onClick=${() => { setShowAddForm((s) => !s); setShowGenerator(false); }}
                >
                  ${showAddForm ? "Close Manual Form" : "+ Add New Question"}
                </button>
                <button
                  type="button"
                  class=${`btn btn-sm ${showGenerator ? "btn-primary" : "btn-success"}`}
                  onClick=${() => { setShowGenerator((s) => !s); setShowAddForm(false); }}
                >
                  ${showGenerator ? "Close Generator" : "Generate Questions"}
                </button>
              </div>
            </div>
          </div>

          ${showAddForm &&
          html`
            <form class="card" onSubmit=${handleCreateQuestion}>
              <h3 style=${{ marginTop: 0 }}>Add a New Question</h3>
              <div class="grid-2">
                <div class="field">
                  <label>Learning Outcome</label>
                  <select class="select" value=${newOutcomeId} onChange=${(e) => setNewOutcomeId(e.target.value)}>
                    ${outcomes.map((o) => html`<option key=${o.id} value=${String(o.id)}>${o.code} — ${o.title}</option>`)}
                  </select>
                </div>
                <div class="grid-2">
                  <div class="field">
                    <label>Difficulty</label>
                    <select class="select" value=${newDifficulty} onChange=${(e) => setNewDifficulty(e.target.value)}>
                      <option value="foundational">Foundational</option>
                      <option value="intermediate">Intermediate</option>
                      <option value="advanced">Advanced</option>
                    </select>
                  </div>
                  <div class="field">
                    <label>Assessment Type</label>
                    <select
                      class="select"
                      value=${newIsFollowUp ? "follow_up" : "diagnostic"}
                      onChange=${(e) => setNewIsFollowUp(e.target.value === "follow_up")}
                    >
                      <option value="diagnostic">Diagnostic</option>
                      <option value="follow_up">Follow-Up</option>
                    </select>
                  </div>
                </div>
              </div>

              <div class="field">
                <label>Question Text</label>
                <input
                  class="input"
                  required
                  minLength="5"
                  value=${newQuestionText}
                  onInput=${(e) => setNewQuestionText(e.target.value)}
                  placeholder="e.g. Solve for x: 4x - 5 = 19"
                />
              </div>

              <div class="grid-2">
                ${newOptions.map(
                  (opt, idx) => html`
                    <div class="field" key=${idx}>
                      <label>Option ${String.fromCharCode(65 + idx)}</label>
                      <input
                        class="input"
                        required=${idx < 2}
                        value=${opt}
                        onInput=${(e) =>
                          setNewOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                        }
                        placeholder=${`Choice ${String.fromCharCode(65 + idx)}`}
                      />
                    </div>
                  `
                )}
              </div>

              <div class="grid-2">
                <div class="field">
                  <label>Correct Answer Option</label>
                  <select
                    class="select"
                    value=${String(newCorrectIdx)}
                    onChange=${(e) => setNewCorrectIdx(Number(e.target.value))}
                  >
                    ${newOptions.map(
                      (opt, idx) => html`
                        <option key=${idx} value=${String(idx)}>
                          Option ${String.fromCharCode(65 + idx)}${opt.trim() ? `: ${opt.trim()}` : ""}
                        </option>
                      `
                    )}
                  </select>
                </div>
                <div class="field">
                  <label>Step-by-Step Explanation</label>
                  <input
                    class="input"
                    value=${newExplanation}
                    onInput=${(e) => setNewExplanation(e.target.value)}
                    placeholder="Explain how to arrive at the correct answer..."
                  />
                </div>
              </div>

              <button type="submit" class="btn btn-primary" disabled=${busyAction}>
                ${busyAction ? "Saving..." : "Save Question to Bank"}
              </button>
            </form>
          `}

          ${showGenerator &&
          html`
            <div class="card">
              <h3 style=${{ marginTop: 0 }}>Generate New Algebra Questions</h3>
              <p class="muted small" style=${{ marginTop: "-6px" }}>
                Generates fresh practice/diagnostic items aligned to the selected learning outcome. Review the drafts below before saving them to the question bank.
              </p>
              <form onSubmit=${handleGenerateQuestions}>
                <div class="grid-4">
                  <div class="field">
                    <label>Learning Outcome</label>
                    <select class="select" value=${genOutcomeId} onChange=${(e) => setGenOutcomeId(e.target.value)}>
                      ${outcomes.map((o) => html`<option key=${o.id} value=${String(o.id)}>${o.code} — ${o.title}</option>`)}
                    </select>
                  </div>
                  <div class="field">
                    <label>How Many</label>
                    <select class="select" value=${String(genCount)} onChange=${(e) => setGenCount(Number(e.target.value))}>
                      ${[1, 2, 3, 4, 5].map((n) => html`<option key=${n} value=${String(n)}>${n} question(s)</option>`)}
                    </select>
                  </div>
                  <div class="field">
                    <label>Difficulty</label>
                    <select class="select" value=${genDifficulty} onChange=${(e) => setGenDifficulty(e.target.value)}>
                      <option value="foundational">Foundational</option>
                      <option value="intermediate">Intermediate</option>
                      <option value="advanced">Advanced</option>
                    </select>
                  </div>
                  <div class="field">
                    <label>Assessment Type</label>
                    <select
                      class="select"
                      value=${genIsFollowUp ? "follow_up" : "diagnostic"}
                      onChange=${(e) => setGenIsFollowUp(e.target.value === "follow_up")}
                    >
                      <option value="diagnostic">Diagnostic</option>
                      <option value="follow_up">Follow-Up</option>
                    </select>
                  </div>
                </div>
                <button type="submit" class="btn btn-success" disabled=${busyAction}>
                  ${busyAction ? "Generating..." : "Generate Question Drafts"}
                </button>
              </form>

              ${generatedDrafts.length > 0 &&
              html`
                <div class="stack" style=${{ marginTop: "18px", paddingTop: "16px", borderTop: "1px solid var(--border)" }}>
                  <div class="row-between">
                    <strong>Generated Drafts (${generatedDrafts.length})</strong>
                    <button type="button" class="btn btn-primary btn-sm" disabled=${busyAction} onClick=${handleSaveAllGenerated}>
                      Save All ${generatedDrafts.length} to Bank
                    </button>
                  </div>
                  ${generatedDrafts.map(
                    (d, idx) => html`
                      <div key=${idx} style=${{ padding: "14px", border: "1px solid var(--border)", borderRadius: "10px", background: "#fcfdff" }}>
                        <div class="row-between">
                          <div>
                            <span class="badge badge-neutral">${d.outcome_code}</span>
                            <span class="badge badge-neutral" style=${{ marginLeft: "6px" }}>${d.is_follow_up ? "Follow-Up" : "Diagnostic"} · ${d.difficulty}</span>
                            <span class="badge badge-approved" style=${{ marginLeft: "6px" }}>
                              ${d.generator_source === "gemini" ? "Gemini AI" : "Algebra Engine"}
                            </span>
                          </div>
                          <div style=${{ display: "flex", gap: "8px" }}>
                            <button type="button" class="btn btn-success btn-sm" disabled=${busyAction} onClick=${() => handleSaveGeneratedDraft(idx)}>
                              Save to Bank
                            </button>
                            <button
                              type="button"
                              class="btn btn-secondary btn-sm"
                              onClick=${() => setGeneratedDrafts((prev) => prev.filter((_, i) => i !== idx))}
                            >
                              Discard
                            </button>
                          </div>
                        </div>
                        <h4 style=${{ margin: "10px 0 6px" }}>${d.question_text}</h4>
                        <div class="small muted">Options: ${d.options.join(" | ")} · Correct: <strong>${d.correct_option}</strong></div>
                        <div class="small muted" style=${{ marginTop: "4px" }}>Explanation: ${d.explanation}</div>
                      </div>
                    `
                  )}
                </div>
              `}
            </div>
          `}

          ${questions.map((q) => {
            const draft = questionDrafts[q.id] || {};
            const selectedOutcomeId = draft.outcomeId ?? String(q.outcome_id);
            const feedbackVal = draft.feedback ?? (q.latest_review_feedback || "");
            return html`
              <div key=${q.id} class="card">
                <div class="row-between">
                  <div>
                    <span class="badge badge-neutral">Q#${q.id} · ${q.is_follow_up ? "Follow-Up" : "Diagnostic"} · ${q.difficulty}</span>
                    <span class="badge badge-neutral" style=${{ marginLeft: "6px" }}>${q.outcome_code} (${q.topic_name})</span>
                  </div>
                  ${q.latest_review_status
                    ? html`<span class=${`badge badge-${q.latest_review_status}`}>Mapping ${q.latest_review_status}</span>`
                    : html`<span class="badge badge-neutral">Unreviewed</span>`}
                </div>
                <h4 style=${{ margin: "10px 0 6px" }}>${q.question_text}</h4>
                <div class="small muted" style=${{ marginBottom: "12px" }}>
                  Options: ${q.options.join(" | ")} · Correct: <strong>${q.correct_option}</strong>
                </div>
                <div class="grid-2">
                  <div class="field">
                    <label>Mapped Learning Outcome</label>
                    <select
                      class="select"
                      value=${selectedOutcomeId}
                      onChange=${(e) =>
                        setQuestionDrafts((prev) => ({
                          ...prev,
                          [q.id]: { ...prev[q.id], outcomeId: e.target.value },
                        }))
                      }
                    >
                      ${outcomes.map(
                        (o) => html`<option key=${o.id} value=${String(o.id)}>${o.code} — ${o.title}</option>`
                      )}
                    </select>
                  </div>
                  <div class="field">
                    <label>Review Feedback</label>
                    <input
                      class="input"
                      value=${feedbackVal}
                      onInput=${(e) =>
                        setQuestionDrafts((prev) => ({
                          ...prev,
                          [q.id]: { ...prev[q.id], feedback: e.target.value },
                        }))
                      }
                      placeholder="Confirm alignment or describe mapping issue..."
                    />
                  </div>
                </div>
                <div style=${{ display: "flex", gap: "10px" }}>
                  <button class="btn btn-success btn-sm" onClick=${() => handleQuestionReview(q, "approved")}>
                    Approve Mapping
                  </button>
                  <button class="btn btn-danger btn-sm" onClick=${() => handleQuestionReview(q, "flagged")}>
                    Flag / Save Feedback
                  </button>
                </div>
              </div>
            `;
          })}
        </div>
      `}
    </div>
  `;
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState(null);
  const [bootstrapping, setBootstrapping] = useState(Boolean(localStorage.getItem(TOKEN_KEY)));

  const handleLogout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    if (!token) {
      setBootstrapping(false);
      return;
    }
    if (user) {
      setBootstrapping(false);
      return;
    }
    apiFetch("/api/auth/me", {}, token)
      .then((u) => setUser(u))
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY);
        setToken(null);
        setUser(null);
      })
      .finally(() => setBootstrapping(false));
  }, [token, user]);

  function handleAuthenticated(newToken, newUser) {
    localStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
    setUser(newUser);
  }

  if (bootstrapping) {
    return html`<div class="auth-page"><div class="card">Loading Personalized Learning OS...</div></div>`;
  }

  if (!token || !user) {
    return html`<${AuthScreen} onAuthenticated=${handleAuthenticated} />`;
  }

  return html`
    <div class="app-shell">
      <header class="topbar">
        <div class="topbar-inner">
          <div class="brand">
            <div class="brand-mark">PL</div>
            <div>
              <div class="brand-title">Personalized Learning OS</div>
              <div class="brand-sub">Foundational Algebra · Adaptive Mastery Engine</div>
            </div>
          </div>
          <div class="user-pill">
            <span class="role-chip">${user.role}</span>
            <span class="small"><strong>${user.name}</strong></span>
            <button class="btn btn-secondary btn-sm" onClick=${handleLogout}>Sign Out</button>
          </div>
        </div>
      </header>

      <div class="loop-ribbon">
        <div class="loop-inner">
          <span class="muted">Core Adaptive Loop:</span>
          <span class="loop-step">1. Diagnose</span> →
          <span class="loop-step">2. Identify Gaps</span> →
          <span class="loop-step">3. Recommend</span> →
          <span class="loop-step">4. Learn</span> →
          <span class="loop-step">5. Track Progress</span>
        </div>
      </div>

      <main class="main-content">
        ${user.role === "teacher"
          ? html`<${TeacherWorkspace} token=${token} user=${user} onUnauthorized=${handleLogout} />`
          : html`<${StudentWorkspace} token=${token} user=${user} onUnauthorized=${handleLogout} />`}
      </main>
    </div>
  `;
}

ReactDOM.createRoot(document.getElementById("root")).render(html`<${App} />`);
