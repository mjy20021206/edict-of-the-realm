from __future__ import annotations

from dataclasses import dataclass
from os import getenv
from pathlib import Path


@dataclass(frozen=True, slots=True)
class GatewaySettings:
    """Runtime-only provider settings. Values are read from environment, never API input."""

    embedding_api_key: str
    embedding_base_url: str
    embedding_model: str
    agent_api_key: str
    agent_base_url: str
    agent_model: str
    timeout_seconds: float = 30.0
    max_retries: int = 2
    rate_limit_requests: int = 60
    rate_limit_window_seconds: float = 60.0
    rag_persist_directory: Path = Path(".rag-data")

    @classmethod
    def from_environment(cls) -> "GatewaySettings":
        return cls(
            embedding_api_key=getenv("SILICONFLOW_API_KEY", "").strip(),
            embedding_base_url=getenv("SILICONFLOW_BASE_URL", "https://api.siliconflow.cn/v1").rstrip("/"),
            embedding_model=getenv("SILICONFLOW_EMBEDDING_MODEL", "BAAI/bge-m3").strip(),
            agent_api_key=getenv("AGENT_MODEL_API_KEY", "").strip(),
            agent_base_url=getenv("AGENT_MODEL_BASE_URL", "").strip().rstrip("/"),
            agent_model=getenv("AGENT_MODEL_ID", "").strip(),
            timeout_seconds=float(getenv("AI_GATEWAY_TIMEOUT_SECONDS", "30")),
            max_retries=max(0, int(getenv("AI_GATEWAY_MAX_RETRIES", "2"))),
            rate_limit_requests=max(1, int(getenv("AI_GATEWAY_RATE_LIMIT_REQUESTS", "60"))),
            rate_limit_window_seconds=max(1.0, float(getenv("AI_GATEWAY_RATE_LIMIT_WINDOW_SECONDS", "60"))),
            rag_persist_directory=Path(getenv("RAG_PERSIST_DIRECTORY", ".rag-data")),
        )
