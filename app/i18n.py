"""Sentences that the backend writes for the student, in three languages.

The website sends the chosen language in the "X-Lang" header (en / ru / tg).
"""
from fastapi import Header

SUPPORTED = ("en", "ru", "tg")

MESSAGES = {
    "strongest": {
        "en": "Your strongest topic is {topic} ({p}%).",
        "ru": "Ваша самая сильная тема — «{topic}» ({p}%).",
        "tg": "Мавзӯи қавитарини шумо — «{topic}» ({p}%).",
    },
    "weakest": {
        "en": "{topic} needs the most practice ({p}%).",
        "ru": "Больше всего практики нужно по теме «{topic}» ({p}%).",
        "tg": "Мавзӯи «{topic}» бештар машқро талаб мекунад ({p}%).",
    },
    "improving": {
        "en": "{topic} is improving: {old}% → {new}%.",
        "ru": "Тема «{topic}» улучшается: {old}% → {new}%.",
        "tg": "Мавзӯи «{topic}» беҳтар шуда истодааст: {old}% → {new}%.",
    },
    "declining": {
        "en": "{topic} went down: {old}% → {new}%. Review it again.",
        "ru": "Тема «{topic}» снизилась: {old}% → {new}%. Повторите её.",
        "tg": "Мавзӯи «{topic}» паст шуд: {old}% → {new}%. Онро такрор кунед.",
    },
    "keep_going": {
        "en": "You finished {p}% of the {topic} lessons — keep going!",
        "ru": "Вы прошли {p}% уроков по теме «{topic}» — продолжайте!",
        "tg": "Шумо {p}%-и дарсҳои «{topic}»-ро гузаштед — идома диҳед!",
    },
    "hard_practice": {
        "en": "Olympiad tasks are hard: practise difficult problems with the AI Tutor in Practice mode.",
        "ru": "Олимпиадные задачи сложные: решайте трудные задачи с ИИ-репетитором в режиме «Практика».",
        "tg": "Масъалаҳои олимпиада душворанд: бо омӯзгори ИИ дар реҷаи «Машқ» масъалаҳои мушкил ҳал кунед.",
    },
    "step_study": {
        "en": "Study “{lesson}” ({topic}) in My Learning Path.",
        "ru": "Изучите «{lesson}» ({topic}) в разделе «Мой путь обучения».",
        "tg": "«{lesson}» ({topic})-ро дар «Роҳи омӯзиши ман» омӯзед.",
    },
    "step_tutor": {
        "en": "Ask the AI Tutor in Practice mode for {topic} problems.",
        "ru": "Попросите ИИ-репетитора в режиме «Практика» дать задачи по теме «{topic}».",
        "tg": "Аз омӯзгори ИИ дар реҷаи «Машқ» масъалаҳо оид ба «{topic}» пурсед.",
    },
    "step_retake": {
        "en": "Retake the {subject} test to update your Readiness Score.",
        "ru": "Пройдите тест по предмету «{subject}» ещё раз, чтобы обновить индекс готовности.",
        "tg": "Тести «{subject}»-ро боз супоред, то нишондиҳандаи омодагӣ нав шавад.",
    },
    "next_lesson": {
        "en": "Study “{lesson}” ({topic}, week {week}).",
        "ru": "Изучите «{lesson}» ({topic}, неделя {week}).",
        "tg": "«{lesson}»-ро омӯзед ({topic}, ҳафтаи {week}).",
    },
    "next_test": {
        "en": "All weak-topic lessons are done. Take the {subject} adaptive test to update your plan.",
        "ru": "Все уроки по слабым темам пройдены. Пройдите адаптивный тест по предмету «{subject}», чтобы обновить план.",
        "tg": "Ҳамаи дарсҳои мавзӯъҳои заиф гузашта шуданд. Тести мутобиқшавандаи «{subject}»-ро супоред, то нақша нав шавад.",
    },
}


def t(key: str, lang: str, **values) -> str:
    text = MESSAGES[key].get(lang) or MESSAGES[key]["en"]
    return text.format(**values)


def get_lang(x_lang: str | None = Header(default=None)) -> str:
    """FastAPI dependency: reads the "X-Lang" header. Unknown or missing -> English."""
    lang = (x_lang or "en").lower()[:2]
    return lang if lang in SUPPORTED else "en"
