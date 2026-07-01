from pathlib import Path


_PROMPT_PATH = (
    Path(__file__).resolve().parents[1]
    / ".codex"
    / "skills"
    / "serenity-bottleneck-stock-analysis"
    / "references"
    / "model-prompt.md"
)
_PROMPT = None


def get_serenity_bottleneck_prompt():
    global _PROMPT
    if _PROMPT is None:
        _PROMPT = _PROMPT_PATH.read_text(encoding="utf-8").strip()
    return _PROMPT
