"""Pydantic request and response schemas for Personalized Learning OS."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=200)
    password: str = Field(min_length=6, max_length=128)
    role: Literal["student", "teacher"] = "student"


class LoginRequest(BaseModel):
    email: str
    password: str


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    role: str


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class OutcomeSummaryOut(BaseModel):
    id: int
    topic_id: int
    code: str
    title: str
    description: str
    prerequisite_outcome_id: int | None
    sequence_order: int


class TopicOut(BaseModel):
    id: int
    subject_id: int
    name: str
    description: str
    sequence_order: int
    is_foundational: bool
    outcomes: list[OutcomeSummaryOut]


class SubjectOut(BaseModel):
    id: int
    name: str
    description: str
    topics: list[TopicOut]


class QuizQuestionOut(BaseModel):
    id: int
    outcome_id: int
    outcome_code: str
    outcome_title: str
    topic_id: int
    topic_name: str
    question_text: str
    options: list[str]
    difficulty: str
    is_follow_up: bool


class QuizStartResponse(BaseModel):
    subject_id: int
    subject_name: str
    topic_id: int | None
    assessment_type: str
    questions: list[QuizQuestionOut]


class AnswerSubmission(BaseModel):
    question_id: int
    selected_option: str


class AssessmentSubmitRequest(BaseModel):
    subject_id: int
    topic_id: int | None = None
    assessment_type: Literal["diagnostic", "follow_up"] = "diagnostic"
    answers: list[AnswerSubmission] = Field(min_length=1)


class QuestionFeedbackOut(BaseModel):
    question_id: int
    question_text: str
    outcome_id: int
    outcome_code: str
    outcome_title: str
    selected_option: str
    correct_option: str
    is_correct: bool
    explanation: str


class OutcomeGapItemOut(BaseModel):
    outcome_id: int
    outcome_code: str
    outcome_title: str
    outcome_description: str
    topic_id: int
    topic_name: str
    is_foundational: bool
    correct_count: int
    total_count: int
    accuracy_percent: float
    mastery_status: Literal["strong", "needs_improvement", "not_understood"]
    mastery_label: str


class ResourceRecommendationOut(BaseModel):
    resource_id: int
    outcome_id: int
    outcome_code: str
    outcome_title: str
    title: str
    resource_type: str
    resource_link: str
    source: str
    difficulty_level: str
    estimated_minutes: int
    summary: str
    recommendation_reason: str
    is_completed: bool


class AssessmentResultOut(BaseModel):
    assessment_id: int
    assessment_type: str
    subject_id: int
    topic_id: int | None
    score_percent: float
    correct_count: int
    total_questions: int
    created_at: datetime
    question_feedback: list[QuestionFeedbackOut]
    gap_report: list[OutcomeGapItemOut]
    recommendations: list[ResourceRecommendationOut]


class LearningPathStepOut(BaseModel):
    step_number: int
    outcome_id: int
    outcome_code: str
    outcome_title: str
    outcome_description: str
    topic_id: int
    topic_name: str
    is_foundational: bool
    prerequisite_outcome_code: str | None
    mastery_status: str
    mastery_label: str
    accuracy_percent: float
    priority_reason: str
    recommended_resources: list[ResourceRecommendationOut]


class LearningPathOut(BaseModel):
    subject_name: str
    has_diagnostic: bool
    needs_reassessment: bool
    gap_outcome_ids: list[int]
    steps: list[LearningPathStepOut]


class AssessmentHistoryItemOut(BaseModel):
    id: int
    assessment_type: str
    topic_id: int | None
    topic_name: str | None
    score_percent: float
    correct_count: int
    total_questions: int
    created_at: datetime


class DashboardOut(BaseModel):
    student_name: str
    subject_name: str
    overall_progress_percent: float
    total_outcomes: int
    strong_count: int
    needs_improvement_count: int
    not_understood_count: int
    unassessed_count: int
    completed_resources_count: int
    total_recommended_resources_count: int
    outcome_progress: list[OutcomeGapItemOut]
    revision_highlights: list[OutcomeGapItemOut]
    assessment_history: list[AssessmentHistoryItemOut]


class ResourceCompletionRequest(BaseModel):
    completed: bool = True


class TeacherQuestionReviewOut(BaseModel):
    id: int
    question_text: str
    options: list[str]
    correct_option: str
    difficulty: str
    is_follow_up: bool
    outcome_id: int
    outcome_code: str
    outcome_title: str
    topic_name: str
    latest_review_status: str | None
    latest_review_feedback: str | None


class TeacherResourceOut(BaseModel):
    id: int
    outcome_id: int
    outcome_code: str
    outcome_title: str
    title: str
    resource_type: str
    resource_link: str
    source: str
    difficulty_level: str
    estimated_minutes: int
    summary: str
    review_status: str
    teacher_feedback: str


class ResourceReviewUpdateRequest(BaseModel):
    review_status: Literal["approved", "rejected", "pending"]
    teacher_feedback: str = ""


class QuestionMappingReviewRequest(BaseModel):
    status: Literal["approved", "flagged"]
    feedback: str = ""
    reassign_outcome_id: int | None = None


class TeacherOutcomeDifficultyOut(BaseModel):
    outcome_id: int
    outcome_code: str
    outcome_title: str
    topic_name: str
    assessed_students: int
    average_accuracy_percent: float
    gap_students_count: int


class TeacherOverviewOut(BaseModel):
    total_students: int
    total_assessments: int
    approved_resources: int
    pending_resources: int
    flagged_questions: int
    outcome_difficulties: list[TeacherOutcomeDifficultyOut]


class TeacherStudentTestOut(BaseModel):
    id: int
    assessment_type: str
    topic_name: str
    score_percent: float
    correct_count: int
    total_questions: int
    created_at: datetime


class TeacherStudentPerformanceOut(BaseModel):
    student_id: int
    student_name: str
    student_email: str
    assessments_count: int
    latest_score_percent: float | None
    average_score_percent: float | None
    strong_count: int
    needs_improvement_count: int
    not_understood_count: int
    assessments: list[TeacherStudentTestOut]


class TeacherQuestionCreateRequest(BaseModel):
    outcome_id: int
    question_text: str = Field(min_length=5, max_length=1000)
    options: list[str] = Field(min_length=2, max_length=6)
    correct_option: str = Field(min_length=1, max_length=255)
    explanation: str = ""
    difficulty: Literal["foundational", "intermediate", "advanced"] = "foundational"
    is_follow_up: bool = False


class TeacherQuestionGenerateRequest(BaseModel):
    outcome_id: int
    count: int = Field(default=2, ge=1, le=5)
    difficulty: Literal["foundational", "intermediate", "advanced"] = "foundational"
    is_follow_up: bool = False
    use_ai: bool = True


class GeneratedQuestionDraftOut(BaseModel):
    outcome_id: int
    outcome_code: str
    outcome_title: str
    question_text: str
    options: list[str]
    correct_option: str
    explanation: str
    difficulty: str
    is_follow_up: bool
    generator_source: str
