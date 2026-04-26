"""统一的存储后端：优先使用 Redis（Docker 持久化），回退到内存存储

在 docker-compose 环境中，Redis 的 appendonly.aof 文件保存在持久卷中，
重启容器后数据不丢失。无 Docker 时自动回退到进程内 dict。
"""

import logging
import threading

import redis.asyncio as aioredis
import redis as sync_redis

from app.core.config import settings

logger = logging.getLogger(__name__)

_store: dict[str, str] = {}
_lock = threading.Lock()

_redis: aioredis.Redis | None = None
_sync: sync_redis.Redis | None = None
_redis_available = False


async def get_redis() -> aioredis.Redis:
    """获取 Redis 连接，失败则返回内存伪装对象"""
    global _redis, _sync, _redis_available
    if _redis is not None:
        return _redis if _redis_available else _AsyncRedisCompat()

    try:
        _redis = aioredis.from_url(settings.redis_url, decode_responses=True)
        await _redis.ping()
        _sync = sync_redis.from_url(settings.redis_url, decode_responses=True)
        _sync.ping()
        _redis_available = True
        logger.info("已连接到 Redis: %s", settings.redis_url)
    except Exception as e:
        logger.warning("Redis 不可用 (%s)，使用内存存储", e)
        _redis_available = False

    return _redis if _redis_available else _AsyncRedisCompat()


async def close_redis():
    global _redis, _sync, _redis_available
    if _redis_available and _redis is not None:
        try:
            await _redis.close()
        except Exception:
            pass
    _redis = None
    _sync = None
    _redis_available = False


class MemoryStore:
    """同步存储，兼容 memory_store.get / .set 用法

    - Redis 可用时 → 自动读写 Redis（持久化）
    - Redis 不可用 → 回退到进程内 dict（进程重启后丢失）
    """

    def get(self, key: str) -> str | None:
        if _redis_available and _sync is not None:
            try:
                return _sync.get(key)
            except Exception:
                pass
        with _lock:
            return _store.get(key)

    def set(self, key: str, value: str):
        if _redis_available and _sync is not None:
            try:
                _sync.set(key, value)
                return
            except Exception:
                pass
        with _lock:
            _store[key] = value


memory_store = MemoryStore()


class _AsyncRedisCompat:
    """伪装 async Redis 客户端，使已有代码零改动使用内存存储"""

    async def get(self, key: str) -> str | None:
        return memory_store.get(key)

    async def set(self, key: str, value: str):
        memory_store.set(key, value)
