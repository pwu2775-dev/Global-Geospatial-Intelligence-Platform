from __future__ import annotations

import json
import re

import pytest

from envelope import Meta, error_envelope, ok_envelope, to_text


def test_ok_envelope_has_contract_shape_and_empty_warnings() -> None:
    envelope = ok_envelope({"名称": "北京"}, Meta(layer_id="osint.datacenters"))

    assert envelope["ok"] is True
    assert envelope["data"] == {"名称": "北京"}
    assert envelope["meta"]["layer_id"] == "osint.datacenters"
    assert envelope["warnings"] == []


def test_error_envelope_has_null_data_and_error_details() -> None:
    envelope = error_envelope(
        "upstream_error",
        "后端不可用",
        retryable=True,
        warnings=None,
    )

    assert envelope["ok"] is False
    assert envelope["data"] is None
    assert envelope["error"] == {
        "kind": "upstream_error",
        "message": "后端不可用",
        "retryable": True,
    }
    assert envelope["warnings"] == []


def test_meta_rejects_truncation_without_reason() -> None:
    with pytest.raises(ValueError, match="truncation_reason"):
        Meta(truncated=True)


def test_meta_fills_fetched_at_with_utc_z_timestamp() -> None:
    meta = Meta()

    assert meta.fetched_at is not None
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z", meta.fetched_at)


def test_to_text_keeps_chinese_characters_unescaped() -> None:
    text = to_text(ok_envelope({"名称": "北京"}, Meta()))

    assert "北京" in text
    assert "\\u5317\\u4eac" not in text
    assert json.loads(text)["data"]["名称"] == "北京"
