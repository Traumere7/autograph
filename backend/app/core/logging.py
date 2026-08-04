"""统一日志配置：应用级 logger，输出带时间戳与模块名。"""
from __future__ import annotations

import logging

_FORMAT = "%(asctime)s %(levelname)s [%(name)s] %(message)s"
_DATEFMT = "%Y-%m-%d %H:%M:%S"

logger = logging.getLogger("autograph")


def setup_logging(level: int = logging.INFO) -> None:
    if not logging.getLogger().handlers:
        logging.basicConfig(level=level, format=_FORMAT, datefmt=_DATEFMT)
    logger.setLevel(level)
    logger.info("AutoGraph logging initialized")
