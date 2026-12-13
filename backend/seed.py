"""Database seeding for Foundational Algebra MVP curriculum and demo users."""

from __future__ import annotations

import json
import random

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.auth import hash_password
from backend.models import LearningOutcome, Question, Resource, Subject, Topic, User


def _shuffle_options_for_question(question_id_seed: int, options: list[str]) -> list[str]:
    """Return a copy of options shuffled deterministically so correct answers span A-D."""
    shuffled = list(options)
    random.Random(20260 + question_id_seed).shuffle(shuffled)
    return shuffled


def _ensure_varied_option_positions(db: Session) -> None:
    """Fix legacy seeded databases where every question had correct_option at index 0."""
    questions = db.scalars(select(Question).order_by(Question.id)).all()
    if not questions:
        return
    if all(json.loads(q.options_json)[0] == q.correct_option for q in questions):
        for q in questions:
            opts = json.loads(q.options_json)
            q.options_json = json.dumps(_shuffle_options_for_question(q.id, opts))
        db.commit()


def seed_database(db: Session) -> None:
    """Populate initial demo users, Foundational Algebra curriculum, questions, and resources idempotently."""
    existing_subject = db.scalar(select(Subject).where(Subject.name == "Mathematics: Foundational Algebra"))
    if existing_subject:
        _ensure_varied_option_positions(db)
        return

    try:
        _seed_initial_data(db)
    except IntegrityError:
        # Another serverless worker seeded concurrently on cold start.
        db.rollback()


def _seed_initial_data(db: Session) -> None:
    # Demo accounts for immediate validation (PRD Section 11)
    student = User(
        name="Aarav Sharma",
        email="student@personalos.edu",
        role="student",
        password_hash=hash_password("student123"),
    )
    teacher = User(
        name="Prof. Elena Vance",
        email="teacher@personalos.edu",
        role="teacher",
        password_hash=hash_password("teacher123"),
    )
    db.add_all([student, teacher])
    db.flush()

    subject = Subject(
        name="Mathematics: Foundational Algebra",
        description=(
            "Master essential algebraic reasoning from order of operations and signed arithmetic "
            "through linear equations, inequalities, and proportional problem solving."
        ),
    )
    db.add(subject)
    db.flush()

    topics_data = [
        {
            "key": "t1",
            "name": "Order of Operations & Signed Numbers",
            "description": "Build arithmetic precision with PEMDAS, exponents, negative integers, and absolute values.",
            "sequence_order": 1,
            "is_foundational": True,
        },
        {
            "key": "t2",
            "name": "Algebraic Expressions & Like Terms",
            "description": "Translate verbal situations into algebra, substitute values, and simplify expressions.",
            "sequence_order": 2,
            "is_foundational": True,
        },
        {
            "key": "t3",
            "name": "Linear Equations",
            "description": "Isolate variables systematically in one-step, two-step, and multi-step equations.",
            "sequence_order": 3,
            "is_foundational": False,
        },
        {
            "key": "t4",
            "name": "Inequalities & Proportions",
            "description": "Solve one-variable inequalities and apply ratios and proportions to real-world problems.",
            "sequence_order": 4,
            "is_foundational": False,
        },
    ]

    topic_map: dict[str, Topic] = {}
    for t in topics_data:
        topic = Topic(
            subject_id=subject.id,
            name=t["name"],
            description=t["description"],
            sequence_order=t["sequence_order"],
            is_foundational=t["is_foundational"],
        )
        db.add(topic)
        db.flush()
        topic_map[t["key"]] = topic

    outcomes_spec = [
        ("ALG-1.1", "t1", "Order of Operations (PEMDAS)", "Evaluate multi-step numeric expressions with parentheses and exponents.", None, 1),
        ("ALG-1.2", "t1", "Signed Numbers & Absolute Value", "Add, subtract, multiply, and divide negative integers and absolute values.", "ALG-1.1", 2),
        ("ALG-2.1", "t2", "Expressions & Substitution", "Translate verbal phrases into algebraic expressions and evaluate substitutions.", "ALG-1.2", 1),
        ("ALG-2.2", "t2", "Like Terms & Distributive Property", "Simplify algebraic expressions by distributing and combining like terms.", "ALG-2.1", 2),
        ("ALG-3.1", "t3", "One-Step & Two-Step Equations", "Solve linear equations in one variable using inverse operations.", "ALG-2.2", 1),
        ("ALG-3.2", "t3", "Multi-Step Equations (Both Sides)", "Solve equations with parentheses and variables on both sides.", "ALG-3.1", 2),
        ("ALG-4.1", "t4", "Linear Inequalities", "Solve one-variable linear inequalities including sign reversal when multiplying or dividing by negatives.", "ALG-3.1", 1),
        ("ALG-4.2", "t4", "Ratios, Proportions & Word Problems", "Set up and solve proportional equations from quantitative word problems.", "ALG-3.1", 2),
    ]

    outcome_map: dict[str, LearningOutcome] = {}
    for code, t_key, title, desc, prereq_code, seq in outcomes_spec:
        prereq_id = outcome_map[prereq_code].id if prereq_code else None
        lo = LearningOutcome(
            topic_id=topic_map[t_key].id,
            code=code,
            title=title,
            description=desc,
            prerequisite_outcome_id=prereq_id,
            sequence_order=seq,
        )
        db.add(lo)
        db.flush()
        outcome_map[code] = lo

    # 16 Diagnostic questions + 16 Follow-up questions (2 per outcome each)
    questions_spec = [
        # ALG-1.1
        ("ALG-1.1", "Evaluate: 3 + 4 × 2² - 6", ["13", "22", "19", "10"], "13", "Exponents first: 2² = 4. Multiply: 4 × 4 = 16. Then left to right: 3 + 16 - 6 = 13.", "foundational", False),
        ("ALG-1.1", "Evaluate: (8 - 2)² ÷ 3 + 5", ["17", "9", "23", "11"], "17", "Parentheses first: (8 - 2) = 6. Exponent: 6² = 36. Divide: 36 ÷ 3 = 12. Add: 12 + 5 = 17.", "foundational", False),
        ("ALG-1.1", "Evaluate: 20 - 3 × (2 + 4)", ["2", "102", "14", "8"], "2", "Parentheses first: 2 + 4 = 6. Multiply: 3 × 6 = 18. Subtract: 20 - 18 = 2.", "foundational", True),
        ("ALG-1.1", "Evaluate: 5 + 2 × 3²", ["23", "41", "63", "17"], "23", "Exponent first: 3² = 9. Multiply: 2 × 9 = 18. Add: 5 + 18 = 23.", "foundational", True),
        # ALG-1.2
        ("ALG-1.2", "Evaluate: -7 - (-12) + (-3)", ["2", "-22", "8", "-16"], "2", "Subtracting -12 adds 12: -7 + 12 - 3 = 5 - 3 = 2.", "foundational", False),
        ("ALG-1.2", "Evaluate: |-9| - 4 × (-2)", ["17", "1", "-17", "-1"], "17", "|-9| = 9 and 4 × (-2) = -8. So 9 - (-8) = 9 + 8 = 17.", "foundational", False),
        ("ALG-1.2", "Evaluate: (-4) × (-5) - 14", ["6", "-34", "-6", "34"], "6", "(-4) × (-5) = +20. Then 20 - 14 = 6.", "foundational", True),
        ("ALG-1.2", "Evaluate: -18 ÷ 3 + |-4|", ["-2", "-10", "2", "10"], "-2", "-18 ÷ 3 = -6 and |-4| = 4. Then -6 + 4 = -2.", "foundational", True),
        # ALG-2.1
        ("ALG-2.1", "Evaluate 3x - 2y when x = 4 and y = -5.", ["22", "2", "-2", "17"], "22", "Substitute x = 4 and y = -5: 3(4) - 2(-5) = 12 + 10 = 22.", "foundational", False),
        ("ALG-2.1", "Which expression represents '5 less than twice a number n'?", ["2n - 5", "5 - 2n", "2(n - 5)", "5n - 2"], "2n - 5", "'Twice a number n' is 2n, and '5 less than' subtracts 5 from it: 2n - 5.", "foundational", False),
        ("ALG-2.1", "Evaluate 2a² + 3 when a = -3.", ["21", "-15", "39", "15"], "21", "(-3)² = 9, so 2(9) + 3 = 18 + 3 = 21.", "foundational", True),
        ("ALG-2.1", "Which expression represents 'three times the sum of x and 4'?", ["3(x + 4)", "3x + 4", "x + 12", "3 + 4x"], "3(x + 4)", "The sum of x and 4 is (x + 4); multiplying that entire sum by 3 gives 3(x + 4).", "foundational", True),
        # ALG-2.2
        ("ALG-2.2", "Simplify: 4(2x - 3) + 5x", ["13x - 12", "13x - 3", "8x - 12", "11x - 12"], "13x - 12", "Distribute 4: 8x - 12 + 5x. Combine like terms: (8x + 5x) - 12 = 13x - 12.", "foundational", False),
        ("ALG-2.2", "Simplify: 7y - 2(3y - 4)", ["y + 8", "y - 8", "y - 4", "13y + 8"], "y + 8", "Distribute -2 carefully: 7y - 6y + 8 = y + 8.", "intermediate", False),
        ("ALG-2.2", "Simplify: 3(x + 5) - 2(x - 1)", ["x + 17", "x + 13", "5x + 13", "x + 4"], "x + 17", "3x + 15 - 2x + 2 = (3x - 2x) + (15 + 2) = x + 17.", "intermediate", True),
        ("ALG-2.2", "Simplify: 5m + 2n - 3m + 6n", ["2m + 8n", "8m + 8n", "2m - 4n", "10mn"], "2m + 8n", "Combine m terms (5m - 3m = 2m) and n terms (2n + 6n = 8n).", "foundational", True),
        # ALG-3.1
        ("ALG-3.1", "Solve for x: 3x - 7 = 14", ["x = 7", "x = 21", "x = 3", "x = 7/3"], "x = 7", "Add 7 to both sides: 3x = 21. Divide by 3: x = 7.", "foundational", False),
        ("ALG-3.1", "Solve for x: (x / 4) + 5 = 9", ["x = 16", "x = 1", "x = 36", "x = 56"], "x = 16", "Subtract 5: x / 4 = 4. Multiply by 4: x = 16.", "foundational", False),
        ("ALG-3.1", "Solve for x: 5x + 8 = -12", ["x = -4", "x = 4", "x = -0.8", "x = -20"], "x = -4", "Subtract 8: 5x = -20. Divide by 5: x = -4.", "foundational", True),
        ("ALG-3.1", "Solve for x: 2x - 9 = 11", ["x = 10", "x = 1", "x = 20", "x = 5"], "x = 10", "Add 9: 2x = 20. Divide by 2: x = 10.", "foundational", True),
        # ALG-3.2
        ("ALG-3.2", "Solve for x: 5x - 3 = 2x + 12", ["x = 5", "x = 3", "x = 9", "x = 15/7"], "x = 5", "Subtract 2x: 3x - 3 = 12. Add 3: 3x = 15. Divide by 3: x = 5.", "intermediate", False),
        ("ALG-3.2", "Solve for x: 2(3x - 1) = 4x + 10", ["x = 6", "x = 4", "x = 5.5", "x = 2"], "x = 6", "Expand: 6x - 2 = 4x + 10. Subtract 4x: 2x - 2 = 10. Add 2: 2x = 12 -> x = 6.", "intermediate", False),
        ("ALG-3.2", "Solve for x: 7x + 4 = 3x - 16", ["x = -5", "x = -3", "x = 5", "x = -2"], "x = -5", "Subtract 3x: 4x + 4 = -16. Subtract 4: 4x = -20 -> x = -5.", "intermediate", True),
        ("ALG-3.2", "Solve for x: 3(x + 4) = 5x - 2", ["x = 7", "x = 5", "x = 3", "x = 1"], "x = 7", "Expand: 3x + 12 = 5x - 2. Subtract 3x and add 2: 14 = 2x -> x = 7.", "intermediate", True),
        # ALG-4.1
        ("ALG-4.1", "Solve for x: -3x + 5 ≤ 17", ["x ≥ -4", "x ≤ -4", "x ≤ 4", "x ≥ 4"], "x ≥ -4", "Subtract 5: -3x ≤ 12. Divide by -3 and flip the inequality sign: x ≥ -4.", "intermediate", False),
        ("ALG-4.1", "Solve for x: 2x - 7 > 9", ["x > 8", "x > 1", "x < 8", "x > 16"], "x > 8", "Add 7: 2x > 16. Divide by 2: x > 8.", "foundational", False),
        ("ALG-4.1", "Solve for x: -2x - 4 < 10", ["x > -7", "x < -7", "x < -3", "x > -3"], "x > -7", "Add 4: -2x < 14. Divide by -2 and flip the sign: x > -7.", "intermediate", True),
        ("ALG-4.1", "Solve for x: 4x + 3 ≥ 23", ["x ≥ 5", "x ≥ 6.5", "x ≤ 5", "x ≥ 20"], "x ≥ 5", "Subtract 3: 4x ≥ 20. Divide by 4: x ≥ 5.", "foundational", True),
        # ALG-4.2
        ("ALG-4.2", "Solve the proportion: 3 / 5 = x / 35", ["x = 21", "x = 15", "x = 7", "x = 58"], "x = 21", "Multiply both sides by 35 (or cross-multiply 5x = 105): x = 21.", "foundational", False),
        ("ALG-4.2", "A recipe uses 4 cups of flour for 6 loaves of bread. How many cups are needed for 15 loaves?", ["10 cups", "9 cups", "12 cups", "8 cups"], "10 cups", "Set up 4 / 6 = x / 15. Cross-multiply: 6x = 60 -> x = 10 cups.", "intermediate", False),
        ("ALG-4.2", "Solve the proportion: 7 / 4 = 28 / x", ["x = 16", "x = 49", "x = 12", "x = 7"], "x = 16", "Cross-multiply: 7x = 112 -> x = 16.", "intermediate", True),
        ("ALG-4.2", "A train travels 180 miles in 3 hours. At this constant rate, how far does it travel in 5 hours?", ["300 miles", "240 miles", "360 miles", "270 miles"], "300 miles", "Unit rate is 180 ÷ 3 = 60 mph. In 5 hours: 60 × 5 = 300 miles.", "foundational", True),
    ]

    for idx, (code, text, opts, correct, explanation, diff, is_fu) in enumerate(questions_spec, start=1):
        db.add(
            Question(
                outcome_id=outcome_map[code].id,
                question_text=text,
                options_json=json.dumps(_shuffle_options_for_question(idx, opts)),
                correct_option=correct,
                explanation=explanation,
                difficulty=diff,
                is_follow_up=is_fu,
            )
        )

    # Curated educational resources (at least 2 approved per outcome + 2 pending for teacher review queue)
    resources_spec = [
        ("ALG-1.1", "Order of Operations (PEMDAS) Step-by-Step", "video", "https://www.khanacademy.org/math/cc-sixth-grade-math/cc-6th-arithmetic-operations/cc-6th-order-of-operations/v/order-of-operations", "Khan Academy", "Beginner", 8, "Visual walkthrough of parentheses, exponents, multiplication/division, and addition/subtraction.", "approved"),
        ("ALG-1.1", "PEMDAS Practice Notes & Common Traps", "notes", "https://www.mathsisfun.com/operation-order-pemdas.html", "Math Is Fun", "Beginner", 6, "Concise reference sheet highlighting left-to-right rules for ×/÷ and +/-.", "approved"),
        ("ALG-1.2", "Working with Negative Numbers & Absolute Value", "tutorial", "https://www.khanacademy.org/math/cc-seventh-grade-math/cc-7th-negative-numbers-add-and-subtract", "Khan Academy", "Beginner", 12, "Interactive number-line explanation of adding, subtracting, and multiplying negatives.", "approved"),
        ("ALG-1.2", "Integer Sign Rules Quick Guide", "article", "https://www.purplemath.com/modules/negative.htm", "Purplemath", "Beginner", 7, "Clear breakdown of subtracting negatives and interpreting absolute value bars.", "approved"),
        ("ALG-2.1", "Translating Words into Algebraic Expressions", "article", "https://www.purplemath.com/modules/translat.htm", "Purplemath", "Beginner", 10, "Phrase-to-symbol guide covering 'less than', 'sum of', and variable substitution.", "approved"),
        ("ALG-2.1", "Evaluating Algebraic Expressions with Negatives", "video", "https://www.khanacademy.org/math/algebra/x2f8bb11595b61c86:foundation-algebra/x2f8bb11595b61c86:substitute-evaluate-expression/v/evaluating-expressions-in-two-variables", "Khan Academy", "Intermediate", 9, "Shows why parentheses matter when substituting negative values into exponents.", "approved"),
        ("ALG-2.2", "Distributive Property & Combining Like Terms", "tutorial", "https://www.khanacademy.org/math/algebra/x2f8bb11595b61c86:foundation-algebra/x2f8bb11595b61c86:combine-like-terms/a/combining-like-terms-review", "Khan Academy", "Beginner", 11, "Guided examples on distributing negative coefficients and grouping like terms.", "approved"),
        ("ALG-2.2", "Simplifying Expressions Cheat Sheet", "notes", "https://tutorial.math.lamar.edu/Classes/Alg/Polynomials.aspx", "Paul's Online Math Notes", "Intermediate", 8, "Compact study notes with worked examples of nested parentheses.", "approved"),
        ("ALG-3.1", "Solving Two-Step Linear Equations", "video", "https://www.khanacademy.org/math/algebra/x2f8bb11595b61c86:solve-equations-inequalities/x2f8bb11595b61c86:linear-equations-parentheses/v/two-step-equations", "Khan Academy", "Beginner", 10, "Balances equations step-by-step using inverse addition/subtraction and multiplication/division.", "approved"),
        ("ALG-3.1", "Inverse Operations Guided Notes", "notes", "https://www.mathsisfun.com/algebra/equations-solving.html", "Math Is Fun", "Beginner", 7, "Visual balance-scale intuition for solving one-step and two-step equations.", "approved"),
        ("ALG-3.2", "Equations with Variables on Both Sides", "tutorial", "https://www.khanacademy.org/math/algebra/x2f8bb11595b61c86:solve-equations-inequalities/x2f8bb11595b61c86:linear-equations-variables-both-sides/v/equations-3", "Khan Academy", "Intermediate", 12, "Strategy for collecting variable terms on one side and constants on the other.", "approved"),
        ("ALG-3.2", "Multi-Step Linear Equations Walkthrough", "article", "https://www.purplemath.com/modules/solvelin3.htm", "Purplemath", "Intermediate", 9, "Step-by-step worked examples including distribution before isolating x.", "approved"),
        ("ALG-4.1", "Why Multiplying by a Negative Flips an Inequality", "video", "https://www.khanacademy.org/math/algebra/x2f8bb11595b61c86:solve-equations-inequalities/x2f8bb11595b61c86:one-step-inequalities/v/inequalities-using-multiplication-and-division", "Khan Academy", "Intermediate", 9, "Explains the number-line flip when dividing or multiplying inequalities by a negative number.", "approved"),
        ("ALG-4.1", "Solving One-Variable Inequalities Notes", "notes", "https://www.mathsisfun.com/algebra/inequality-solving.html", "Math Is Fun", "Beginner", 8, "Summary of safe vs. sign-reversing operations on inequalities.", "approved"),
        ("ALG-4.2", "Solving Proportions & Word Problems", "tutorial", "https://www.khanacademy.org/math/cc-seventh-grade-math/cc-7th-ratio-proportion/cc-7th-write-and-solve-proportions/v/writing-proportions", "Khan Academy", "Beginner", 11, "How to match units across numerators and denominators and cross-multiply accurately.", "approved"),
        ("ALG-4.2", "Ratio & Proportion Applications Guide", "article", "https://www.purplemath.com/modules/ratio4.htm", "Purplemath", "Intermediate", 10, "Real-world rate, recipe scaling, and distance-time proportion setups.", "approved"),
        # Pending teacher review items (PRD 5.6)
        ("ALG-2.2", "Rapid Drills: Distributing Negative Signs", "tutorial", "https://openstax.org/books/elementary-algebra-2e/pages/1-10-properties-of-real-numbers", "OpenStax Algebra", "Intermediate", 15, "Practice set focused exclusively on minus signs outside parentheses.", "pending"),
        ("ALG-4.1", "Graphing Linear Inequalities on Number Lines", "video", "https://openstax.org/books/elementary-algebra-2e/pages/2-7-solve-linear-inequalities", "OpenStax Algebra", "Beginner", 10, "Open vs. closed endpoints and shading direction for inequalities.", "pending"),
    ]

    for code, title, r_type, link, source, diff, mins, summary, status in resources_spec:
        db.add(
            Resource(
                outcome_id=outcome_map[code].id,
                title=title,
                resource_type=r_type,
                resource_link=link,
                source=source,
                difficulty_level=diff,
                estimated_minutes=mins,
                summary=summary,
                review_status=status,
                teacher_feedback="Verified aligned with Foundational Algebra outcome." if status == "approved" else "",
            )
        )

    db.commit()
