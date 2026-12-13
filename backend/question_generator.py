"""Question generator for Foundational Algebra outcomes (Gemini API with deterministic math fallback)."""

from __future__ import annotations

import json
import os
import random
import urllib.error
import urllib.request
from typing import Callable


def _make_unique_options(correct: str, candidates: list[str]) -> list[str]:
    """Build 4 distinct multiple-choice options including `correct`, shuffled across A-D."""
    unique: list[str] = [correct]
    for item in candidates:
        if item != correct and item not in unique:
            unique.append(item)
        if len(unique) == 4:
            break
    # Pad deterministically if numerical collisions produced fewer than 4 options
    pad_idx = 1
    while len(unique) < 4:
        fallback = f"{correct} ({pad_idx})" if not correct.lstrip("-").isdigit() else str(int(correct) + pad_idx * 2)
        if fallback not in unique:
            unique.append(fallback)
        pad_idx += 1
    random.shuffle(unique)
    return unique


def _gen_alg_1_1(difficulty: str) -> tuple[str, list[str], str, str]:
    a = random.randint(2, 9)
    b = random.randint(2, 6)
    c = random.randint(2, 5)
    d = random.randint(1, 8)
    if difficulty == "foundational":
        ans = a + b * c - d
        text = f"Evaluate: {a} + {b} × {c} - {d}"
        expl = f"Multiply first: {b} × {c} = {b * c}. Then left to right: {a} + {b * c} - {d} = {ans}."
        distractors = [str((a + b) * c - d), str(a + b * (c - d)), str(ans + 4), str(ans - 2)]
    else:
        ans = (a + b) * c - d * 2
        text = f"Evaluate: ({a} + {b}) × {c} - {d} × 2"
        expl = f"Parentheses first: ({a} + {b}) = {a + b}. Multiply: {a + b} × {c} = {(a + b) * c} and {d} × 2 = {d * 2}. Subtract: {ans}."
        distractors = [str(a + b * c - d * 2), str(((a + b) * c - d) * 2), str(ans + 6), str(ans - 4)]
    return text, _make_unique_options(str(ans), distractors), str(ans), expl


def _gen_alg_1_2(difficulty: str) -> tuple[str, list[str], str, str]:
    a = random.randint(3, 12)
    b = random.randint(4, 15)
    c = random.randint(2, 7)
    if difficulty == "foundational":
        ans = -a - (-b) + (-c)
        text = f"Evaluate: -{a} - (-{b}) + (-{c})"
        expl = f"Subtracting -{b} adds {b}: -{a} + {b} - {c} = {ans}."
        distractors = [str(-a - b - c), str(-a + b + c), str(a - b - c), str(ans + 2)]
    else:
        ans = abs(-a) - c * (-2)
        text = f"Evaluate: |-{a}| - {c} × (-2)"
        expl = f"|-{a}| = {a} and {c} × (-2) = -{c * 2}. Subtracting a negative adds: {a} + {c * 2} = {ans}."
        distractors = [str(a - c * 2), str(-a + c * 2), str(-a - c * 2), str(ans + 4)]
    return text, _make_unique_options(str(ans), distractors), str(ans), expl


def _gen_alg_2_1(difficulty: str) -> tuple[str, list[str], str, str]:
    m = random.randint(2, 6)
    n = random.randint(2, 5)
    x_val = random.randint(2, 7)
    y_val = -random.randint(2, 6)
    if difficulty == "foundational":
        ans = m * x_val + n * y_val
        text = f"Evaluate {m}x + {n}y when x = {x_val} and y = {y_val}."
        expl = f"Substitute x = {x_val} and y = {y_val}: {m}({x_val}) + {n}({y_val}) = {m * x_val} + ({n * y_val}) = {ans}."
        distractors = [str(m * x_val - n * y_val), str((m + n) * (x_val + y_val)), str(ans + 5), str(-ans)]
    else:
        ans = m * (x_val ** 2) - abs(y_val)
        text = f"Evaluate {m}x² - {abs(y_val)} when x = -{x_val}."
        expl = f"(-{x_val})² = {x_val ** 2}, so {m}({x_val ** 2}) - {abs(y_val)} = {m * (x_val ** 2)} - {abs(y_val)} = {ans}."
        distractors = [str(-m * (x_val ** 2) - abs(y_val)), str((m * x_val) ** 2 - abs(y_val)), str(ans + 6), str(ans - 4)]
    return text, _make_unique_options(str(ans), distractors), str(ans), expl


def _gen_alg_2_2(_difficulty: str) -> tuple[str, list[str], str, str]:
    a = random.randint(2, 5)
    b = random.randint(2, 6)
    c = random.randint(1, 5)
    d = random.randint(2, 7)
    coeff = a * b + d
    const = -a * c
    ans = f"{coeff}x - {abs(const)}"
    text = f"Simplify: {a}({b}x - {c}) + {d}x"
    expl = f"Distribute {a}: {a * b}x - {a * c} + {d}x. Combine x terms: ({a * b} + {d})x - {a * c} = {ans}."
    distractors = [
        f"{coeff}x - {c}",
        f"{a * b}x - {abs(const)}",
        f"{coeff}x + {abs(const)}",
        f"{b + d}x - {abs(const)}",
    ]
    return text, _make_unique_options(ans, distractors), ans, expl


def _gen_alg_3_1(_difficulty: str) -> tuple[str, list[str], str, str]:
    m = random.randint(2, 7)
    x_sol = random.randint(2, 11)
    k = random.randint(3, 12)
    rhs = m * x_sol - k
    ans = f"x = {x_sol}"
    text = f"Solve for x: {m}x - {k} = {rhs}"
    expl = f"Add {k} to both sides: {m}x = {rhs + k}. Divide by {m}: x = {x_sol}."
    distractors = [f"x = {x_sol + 2}", f"x = {max(1, x_sol - 2)}", f"x = {rhs + k}", f"x = {(rhs - k) // m if (rhs - k) % m == 0 else x_sol + 4}"]
    return text, _make_unique_options(ans, distractors), ans, expl


def _gen_alg_3_2(_difficulty: str) -> tuple[str, list[str], str, str]:
    b = random.randint(2, 5)
    diff = random.randint(2, 4)
    a = b + diff
    x_sol = random.randint(2, 9)
    c = random.randint(2, 10)
    d = (a - b) * x_sol - c
    ans = f"x = {x_sol}"
    text = f"Solve for x: {a}x - {c} = {b}x + {d}"
    expl = f"Subtract {b}x: {diff}x - {c} = {d}. Add {c}: {diff}x = {d + c}. Divide by {diff}: x = {x_sol}."
    distractors = [f"x = {x_sol + 1}", f"x = {x_sol + 3}", f"x = {max(1, x_sol - 2)}", f"x = {d + c}"]
    return text, _make_unique_options(ans, distractors), ans, expl


def _gen_alg_4_1(_difficulty: str) -> tuple[str, list[str], str, str]:
    m = random.randint(2, 6)
    x_bound = -random.randint(2, 7)
    k = random.randint(3, 11)
    rhs = -m * x_bound + k
    ans = f"x ≥ {x_bound}"
    text = f"Solve for x: -{m}x + {k} ≤ {rhs}"
    expl = f"Subtract {k}: -{m}x ≤ {rhs - k}. Divide by -{m} and flip the inequality sign: x ≥ {x_bound}."
    distractors = [f"x ≤ {x_bound}", f"x ≥ {-x_bound}", f"x ≤ {-x_bound}", f"x ≥ {x_bound - 2}"]
    return text, _make_unique_options(ans, distractors), ans, expl


def _gen_alg_4_2(_difficulty: str) -> tuple[str, list[str], str, str]:
    num = random.randint(2, 7)
    den = random.randint(3, 9)
    if num == den:
        den += 1
    scale = random.randint(3, 7)
    x_sol = num * scale
    target_den = den * scale
    ans = f"x = {x_sol}"
    text = f"Solve the proportion: {num} / {den} = x / {target_den}"
    expl = f"Multiply both sides by {target_den} (or cross-multiply {den}x = {num * target_den}): x = {x_sol}."
    distractors = [f"x = {x_sol + num}", f"x = {den * scale}", f"x = {scale}", f"x = {max(1, x_sol - 3)}"]
    return text, _make_unique_options(ans, distractors), ans, expl


_GENERATORS: dict[str, Callable[[str], tuple[str, list[str], str, str]]] = {
    "ALG-1.1": _gen_alg_1_1,
    "ALG-1.2": _gen_alg_1_2,
    "ALG-2.1": _gen_alg_2_1,
    "ALG-2.2": _gen_alg_2_2,
    "ALG-3.1": _gen_alg_3_1,
    "ALG-3.2": _gen_alg_3_2,
    "ALG-4.1": _gen_alg_4_1,
    "ALG-4.2": _gen_alg_4_2,
}


def _try_gemini_generate(
    outcome_code: str,
    outcome_title: str,
    outcome_description: str,
    count: int,
    difficulty: str,
    is_follow_up: bool,
) -> list[dict] | None:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None

    kind = "follow-up reassessment" if is_follow_up else "diagnostic"
    prompt = (
        f"Generate {count} distinct multiple-choice {kind} algebra questions for learning outcome "
        f"{outcome_code} ({outcome_title}: {outcome_description}) at {difficulty} difficulty.\n"
        "Return ONLY valid JSON: an array of objects, each with keys "
        '"question_text" (string), "options" (array of 4 unique strings with randomized order), '
        '"correct_option" (exact string matching one of options), and "explanation" (concise step-by-step string).'
    )
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.0-flash:generateContent?key={api_key}"
    )
    body = json.dumps(
        {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0.7},
        }
    ).encode("utf-8")

    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        text = raw["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text)
        if not isinstance(parsed, list):
            return None
        valid: list[dict] = []
        for item in parsed:
            if not isinstance(item, dict):
                continue
            q_text = str(item.get("question_text", "")).strip()
            opts = [str(o).strip() for o in item.get("options", []) if str(o).strip()]
            correct = str(item.get("correct_option", "")).strip()
            expl = str(item.get("explanation", "")).strip()
            if q_text and len(opts) >= 2 and len(set(opts)) == len(opts) and correct in opts:
                random.shuffle(opts)
                valid.append(
                    {
                        "question_text": q_text,
                        "options": opts[:4] if len(opts) > 4 else opts,
                        "correct_option": correct,
                        "explanation": expl,
                        "generator_source": "gemini",
                    }
                )
        return valid[:count] if len(valid) >= count else None
    except (urllib.error.URLError, TimeoutError, KeyError, ValueError, json.JSONDecodeError):
        return None


def generate_questions_for_outcome(
    outcome_code: str,
    outcome_title: str,
    outcome_description: str,
    count: int,
    difficulty: str,
    is_follow_up: bool,
    use_ai: bool = True,
    existing_texts: set[str] | None = None,
) -> list[dict]:
    """Generate `count` algebra questions using Gemini when configured, or verified math templates."""
    if use_ai:
        ai_items = _try_gemini_generate(
            outcome_code=outcome_code,
            outcome_title=outcome_title,
            outcome_description=outcome_description,
            count=count,
            difficulty=difficulty,
            is_follow_up=is_follow_up,
        )
        if ai_items:
            return ai_items

    gen_fn = _GENERATORS.get(outcome_code, _gen_alg_3_1)
    seen = set(existing_texts or set())
    results: list[dict] = []
    attempts = 0
    while len(results) < count and attempts < count * 12:
        attempts += 1
        q_text, opts, correct, expl = gen_fn(difficulty)
        if q_text in seen:
            continue
        seen.add(q_text)
        results.append(
            {
                "question_text": q_text,
                "options": opts,
                "correct_option": correct,
                "explanation": expl,
                "generator_source": "algebra_engine",
            }
        )
    return results
