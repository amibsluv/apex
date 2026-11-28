"""Hand-written test questions in three languages (en / ru / tg).

Q(...) builds one question:
- text and explanation are given as (English, Russian, Tajik)
- options: a list; each option is a plain string (same in every language, e.g. "180°")
  or a tuple (English, Russian, Tajik)
- answer: for multiple choice -> the NUMBER (index) of the correct option, starting from 0;
          for a number answer -> the number as text, e.g. "6"
"""


def Q(qid, topic, difficulty, text, answer, explanation, options=None):
    question = {
        "id": qid,
        "topic": topic,
        "difficulty": difficulty,
        "text": dict(zip(("en", "ru", "tg"), text)),
        "explanation": dict(zip(("en", "ru", "tg"), explanation)),
        "answer": str(answer),
        "options": None,
    }
    if options is not None:
        question["options"] = [
            dict(zip(("en", "ru", "tg"), o)) if isinstance(o, tuple) else {"en": o, "ru": o, "tg": o}
            for o in options
        ]
    return question
