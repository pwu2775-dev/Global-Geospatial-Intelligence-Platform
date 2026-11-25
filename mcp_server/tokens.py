"""MCP 访问令牌的持久化与最小权限校验。

后端 REST API 本身没有鉴权，因此令牌的明文绝不能成为新的落盘泄露面；只保存
高熵令牌的摘要，生成时才把明文交给操作者一次。``recon`` 是主动对外探测，和读取
平台既有数据不同，默认不应授予，避免 Agent 在无意间扩大平台的网络行为边界。
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import tempfile
import time
import uuid
from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass, replace
from pathlib import Path
from threading import Lock
from typing import Any


TOOL_GROUPS: tuple[str, ...] = (
    "discovery", "fetch", "timeseries", "terrain", "simulation", "presentation", "recon",
)
DEFAULT_GROUPS: tuple[str, ...] = ("discovery", "fetch", "timeseries", "terrain")
# 最后使用时间仅用于审计，按分钟落盘可避免每次工具调用都同步重写整个令牌表。
LAST_USED_FLUSH_INTERVAL_S = 60.0


@dataclass(frozen=True)
class TokenRecord:
    id: str
    name: str
    groups: tuple[str, ...]
    created_at: float
    last_used_at: float | None
    revoked: bool
    preview: str


class TokenStoreCorrupted(RuntimeError):
    """令牌文件不可读取时阻止继续运行，避免后续写入抹掉尚可恢复的审计记录。"""

    def __init__(self, path: Path, cause: Exception) -> None:
        super().__init__(f"MCP 令牌存储文件损坏或无法读取: {path}")
        self.path = path
        self.cause = cause


class TokenStore:
    """把令牌审计信息落在本机 JSON，令牌验证不依赖后端进程状态。"""

    def __init__(self, path: Path, *, clock: Callable[[], float] = time.time) -> None:
        self._path = path
        self._clock = clock
        self._tokens: list[dict[str, Any]] = []
        self._dirty_last_used_at: dict[str, float] = {}
        self._thread_lock = Lock()
        if self._path.exists():
            with self._transaction():
                pass

    @contextmanager
    def _transaction(self) -> Iterator[None]:
        # The backend and each stdio process have their own store. Lock a
        # separate file because an atomic replace changes the data file itself.
        self._path.parent.mkdir(parents=True, exist_ok=True)
        lock_path = self._path.with_suffix(self._path.suffix + ".lock")
        with self._thread_lock, lock_path.open("a+b") as lock_file:
            if os.name == "nt":
                import msvcrt

                lock_file.seek(0)
                msvcrt.locking(lock_file.fileno(), msvcrt.LK_LOCK, 1)
            else:
                import fcntl

                fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX)
            self._load()
            yield

    def _load(self) -> None:
        try:
            data = json.loads(self._path.read_text(encoding="utf-8"))
            if not isinstance(data, dict) or not isinstance(data.get("tokens"), list):
                raise ValueError("根对象缺少 tokens 列表")
            if not all(isinstance(entry, dict) for entry in data["tokens"]):
                raise ValueError("tokens 列表包含非对象记录")
            for entry in data["tokens"]:
                self._record(entry)
                if not isinstance(entry.get("sha256"), str):
                    raise ValueError("令牌记录缺少 sha256 摘要")
            self._tokens = data["tokens"]
        except FileNotFoundError:
            self._tokens = []
        except (json.JSONDecodeError, OSError, TypeError, ValueError, KeyError) as exc:
            raise TokenStoreCorrupted(self._path, exc) from exc

    def _save(self) -> None:
        """同目录临时文件替换，避免进程中断时把整个令牌表写成半截 JSON。"""
        self._path.parent.mkdir(parents=True, exist_ok=True)
        temporary_path: Path | None = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=self._path.parent,
                prefix=f".{self._path.name}.",
                suffix=".tmp",
                delete=False,
            ) as temporary_file:
                temporary_path = Path(temporary_file.name)
                json.dump({"tokens": self._tokens}, temporary_file, ensure_ascii=False, indent=2)
                temporary_file.flush()
                os.fsync(temporary_file.fileno())
            os.replace(temporary_path, self._path)
        finally:
            if temporary_path is not None and temporary_path.exists():
                temporary_path.unlink()

    def _persist(self) -> None:
        """在锁内把待写审计时间合并到当前磁盘快照，保留其他进程的变更。"""
        for entry in self._tokens:
            pending = self._dirty_last_used_at.get(str(entry["id"]))
            if pending is not None:
                persisted = entry.get("last_used_at")
                entry["last_used_at"] = pending if persisted is None else max(pending, float(persisted))
        self._save()
        self._dirty_last_used_at.clear()

    def _mark_used(self, entry: dict[str, Any]) -> float:
        token_id = str(entry["id"])
        persisted = entry.get("last_used_at")
        now = self._clock()
        latest = max(now, self._dirty_last_used_at.get(token_id, now))
        if persisted is not None:
            latest = max(latest, float(persisted))
        self._dirty_last_used_at[token_id] = latest
        if persisted is None or latest - float(persisted) >= LAST_USED_FLUSH_INTERVAL_S:
            self._persist()
        return latest

    @staticmethod
    def _digest(plaintext: str) -> str:
        return hashlib.sha256(plaintext.encode("utf-8")).hexdigest()

    @staticmethod
    def _preview(plaintext: str) -> str:
        return f"{plaintext[:11]}••••{plaintext[-2:]}"

    @staticmethod
    def _record(entry: dict[str, Any]) -> TokenRecord:
        return TokenRecord(
            id=str(entry["id"]),
            name=str(entry["name"]),
            groups=tuple(str(group) for group in entry.get("groups", [])),
            created_at=float(entry["created_at"]),
            last_used_at=(
                float(entry["last_used_at"])
                if entry.get("last_used_at") is not None
                else None
            ),
            revoked=bool(entry.get("revoked", False)),
            preview=str(entry["preview"]),
        )

    def mint(self, name: str, groups: Sequence[str] = DEFAULT_GROUPS) -> tuple[str, TokenRecord]:
        cleaned_name = name.strip()
        if not cleaned_name:
            raise ValueError("name 不能为空白")
        selected_groups = tuple(groups)
        invalid_groups = sorted(set(selected_groups) - set(TOOL_GROUPS))
        if invalid_groups:
            raise ValueError(f"包含非法工具组: {', '.join(invalid_groups)}")

        plaintext = f"ggip_mcp_{secrets.token_urlsafe(32)}"
        entry: dict[str, Any] = {
            "id": uuid.uuid4().hex,
            "name": cleaned_name,
            "groups": list(selected_groups),
            "created_at": self._clock(),
            "last_used_at": None,
            "revoked": False,
            "preview": self._preview(plaintext),
            "sha256": self._digest(plaintext),
        }
        with self._transaction():
            self._tokens.append(entry)
            self._persist()
        return plaintext, self._record(entry)

    def verify(self, plaintext: str) -> TokenRecord | None:
        digest = self._digest(plaintext)
        with self._transaction():
            for entry in self._tokens:
                if hmac.compare_digest(digest, entry["sha256"]) and not entry.get("revoked", False):
                    return replace(self._record(entry), last_used_at=self._mark_used(entry))
        return None

    def revoke(self, token_id: str) -> bool:
        with self._transaction():
            for entry in self._tokens:
                if entry.get("id") == token_id:
                    entry["revoked"] = True
                    self._persist()
                    return True
        return False

    def flush(self) -> None:
        """在进程退出前主动写入尚未达到去抖间隔的最后使用时间。"""
        if self._dirty_last_used_at:
            with self._transaction():
                if self._dirty_last_used_at:
                    self._persist()

    def list_tokens(self) -> list[TokenRecord]:
        with self._transaction():
            return [self._record(entry) for entry in self._tokens]

    def allows(self, record: TokenRecord, group: str) -> bool:
        return not record.revoked and group in record.groups

    def authorize_call(self, token_id: str, group: str) -> bool:
        """每次调用按当前持久化授权判断，允许时更新审计时间。"""
        with self._transaction():
            for entry in self._tokens:
                if entry.get("id") == token_id and self.allows(self._record(entry), group):
                    self._mark_used(entry)
                    return True
        return False
