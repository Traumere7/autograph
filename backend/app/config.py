"""全局配置：pydantic-settings 读取环境变量与 backend/.env 文件。
不做缓存，每次调用重新解析，便于修改 .env 后无需重启即可生效。
"""
from __future__ import annotations

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # 服务
    host: str = "127.0.0.1"
    port: int = 8000

    # 数据目录
    upload_dir: Path = BACKEND_DIR / "data" / "uploads"
    # 数据集注册表（供文件库模式重启后恢复元数据）
    registry_file: Path = BACKEND_DIR / "data" / "registry.json"
    # ":memory:" 表示内存库（重启即清空）；也可填文件路径做持久化
    duckdb_path: str = ":memory:"

    # 上传大小限制（MB）
    max_upload_mb: int = 50
    # SQL 查询超时（秒）
    query_timeout_seconds: float = 10.0

    # LLM（DeepSeek / OpenAI 兼容接口）
    llm_api_key: str = ""
    llm_base_url: str = "https://api.deepseek.com"
    llm_model: str = "deepseek-v4-flash"
    llm_json_model: str = "deepseek-v4-flash"
    llm_timeout: float = 60.0
    llm_temperature: float = 0.2


def get_settings() -> Settings:
    settings = Settings()
    # 相对路径统一基于 backend 目录解析，避免受启动时的 cwd 影响
    if not settings.upload_dir.is_absolute():
        settings.upload_dir = BACKEND_DIR / settings.upload_dir
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    return settings
