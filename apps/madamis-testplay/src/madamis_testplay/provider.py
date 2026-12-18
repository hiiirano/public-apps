"""モデル呼び出し。

- AnthropicProvider: 使う人自身の Claude API 認証（`ant auth login` か ANTHROPIC_API_KEY）で呼ぶ
- MockProvider: API を呼ばずに決まった返答を返す（動作確認用・無料）

APIキーはこのツールのどこにも保存・表示・送信しない。認証は公式 SDK に任せる。
"""

from __future__ import annotations

import random
import threading
from dataclasses import dataclass, field
from typing import Any

# サーバー側の拒否時フォールバック（beta）に対応しているモデル
FALLBACK_MODELS = {"claude-opus-5-5", "claude-opus-5", "claude-fable-5-1", "claude-fable-5-2", "claude-sonnet-5-5"}
FALLBACK_BETA = "server-side-fallback-2026-07-01"


class ProviderError(Exception):
    pass


@dataclass
class Reply:
    text: str
    history_content: Any  # 次の呼び出しで assistant ターンとして返すもの
    model: str = ""
    fallback_used: bool = False


@dataclass
class Usage:
    calls: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_input_tokens: int = 0
    cache_creation_input_tokens: int = 0
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def add(self, u: Any) -> None:
        with self._lock:
            self.calls += 1
            if u is None:
                return
            self.input_tokens += getattr(u, "input_tokens", 0) or 0
            self.output_tokens += getattr(u, "output_tokens", 0) or 0
            self.cache_read_input_tokens += getattr(u, "cache_read_input_tokens", 0) or 0
            self.cache_creation_input_tokens += getattr(u, "cache_creation_input_tokens", 0) or 0

    def summary(self) -> str:
        return (
            f"API呼び出し {self.calls} 回 / 入力 {self.input_tokens:,} tokens"
            f"（キャッシュ読込 {self.cache_read_input_tokens:,}・書込 {self.cache_creation_input_tokens:,}）"
            f" / 出力 {self.output_tokens:,} tokens"
        )


def _echo_content(content: list[Any]) -> list[Any]:
    """assistant ターンとして返す内容。

    途中でフォールバックが起きた応答は、最後の fallback ブロックより前の thinking / tool_use を外す
    （API の決まり）。それ以外はそのまま返す。
    """
    last_fb = max((i for i, b in enumerate(content) if getattr(b, "type", None) == "fallback"), default=-1)
    if last_fb < 0:
        return list(content)
    drop = {"thinking", "redacted_thinking", "tool_use"}
    return [b for i, b in enumerate(content) if not (i < last_fb and getattr(b, "type", None) in drop)]


class AnthropicProvider:
    def __init__(self, model: str, effort: str, use_fallbacks: bool = True, max_retries: int = 4):
        try:
            import anthropic
        except ImportError as e:  # pragma: no cover
            raise ProviderError("anthropic パッケージが入っていません。`pip install anthropic` を実行してください") from e
        self._anthropic = anthropic
        self.model = model
        self.effort = effort
        self.use_fallbacks = use_fallbacks and model in FALLBACK_MODELS
        self.usage = Usage()
        # 引数なしの生成: ANTHROPIC_API_KEY → `ant auth login` のプロファイル の順に公式 SDK が認証情報を探す
        self.client = anthropic.Anthropic(max_retries=max_retries)

    def complete(self, system: str, messages: list[dict], *, max_tokens: int = 16000, meta: dict | None = None) -> Reply:
        a = self._anthropic
        params: dict[str, Any] = dict(
            model=self.model,
            max_tokens=max_tokens,
            system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
            messages=messages,
            thinking={"type": "adaptive"},
            output_config={"effort": self.effort},
        )
        try:
            if self.use_fallbacks:
                with self.client.beta.messages.stream(betas=[FALLBACK_BETA], fallbacks="default", **params) as stream:
                    msg = stream.get_final_message()
            else:
                with self.client.messages.stream(**params) as stream:
                    msg = stream.get_final_message()
        except a.AuthenticationError as e:
            raise ProviderError(
                "Claude API の認証に失敗しました。`ant auth login` でサインインするか、"
                "環境変数 ANTHROPIC_API_KEY に自分のAPIキーを設定してください。"
            ) from e
        except a.PermissionDeniedError as e:
            raise ProviderError(f"このアカウントでは {self.model} を使えないようです（権限エラー）。--model で別のモデルを指定してください。") from e
        except a.APIStatusError as e:
            raise ProviderError(f"Claude API がエラーを返しました（HTTP {e.status_code}）: {e.message}") from e
        except a.APIConnectionError as e:
            raise ProviderError("Claude API に接続できませんでした。ネットワークを確認してください。") from e
        except TypeError as e:
            # 認証情報が見つからないときに SDK が出す
            if "api_key" in str(e) or "auth" in str(e).lower():
                raise ProviderError(
                    "Claude API の認証情報が見つかりません。`ant auth login` でサインインするか、"
                    "環境変数 ANTHROPIC_API_KEY に自分のAPIキーを設定してください。"
                ) from e
            raise

        self.usage.add(getattr(msg, "usage", None))
        if msg.stop_reason == "refusal":
            raise ProviderError(
                "モデルがこの依頼への回答を断りました（安全上の判定）。"
                "シナリオの暴力描写などが原因の場合があります。ログを確認してください。"
            )
        text = "".join(b.text for b in msg.content if getattr(b, "type", None) == "text").strip()
        if msg.stop_reason == "max_tokens":
            text += "\n（※出力が上限で途切れました）"
        fallback_used = any(getattr(b, "type", None) == "fallback" for b in msg.content)
        return Reply(text=text, history_content=_echo_content(msg.content), model=getattr(msg, "model", self.model), fallback_used=fallback_used)


class MockProvider:
    """API を呼ばない動作確認用。書式どおりの返答を機械的に返す。"""

    def __init__(self, seed: int = 0):
        self.model = "mock"
        self.usage = Usage()
        self._seed = seed

    def complete(self, system: str, messages: list[dict], *, max_tokens: int = 16000, meta: dict | None = None) -> Reply:
        meta = meta or {}
        self.usage.add(None)
        phase = meta.get("phase", "")
        rng = random.Random(f"{self._seed}-{meta.get('pc', '')}-{phase}-{len(messages)}")
        pc = meta.get("pc", "?")
        if phase in ("initial", "declare", "retry_declare"):
            avail = meta.get("available", [])
            n = meta.get("n", 1)
            picks = rng.sample(avail, min(n, len(avail))) if avail else []
            text = f"【内心】（mock）{pc}はまだ何も確信していない。\n【調査宣言】{'、'.join(picks)}（mock: 適当に選んだ）"
        elif phase == "discuss":
            held = meta.get("held", [])
            reveal = held[:1] if held and rng.random() < 0.7 else []
            text = (
                f"【内心】（mock）{pc}の推理更新。\n"
                f"【発言】（mock）{pc}です。私が調べたのは{'、'.join(held) or 'なし'}です。皆さんの話を聞かせてください。\n"
                f"【公開カード】{'、'.join(reveal) or 'なし'}"
            )
        elif phase in ("vote", "retry_vote"):
            cands = [c for c in meta.get("candidates", []) if c != pc] or meta.get("candidates", ["?"])
            text = (
                f"【投票先】{rng.choice(cands)}\n【死因の理解】（mock）\n【根拠チェーン】（mock）\n"
                "【勝利条件の自己評価】主目的=未達（mock）、副目的=未達（mock）\n【確信度】低"
            )
        elif phase == "report":
            text = "# テストプレイ検証レポート（mock）\n\nこれは --mock で作った見本です。実際のレポートは API で回すと GM が書きます。"
        else:
            text = "（mock）"
        return Reply(text=text, history_content=text, model="mock")

