"""Saffir-Simpson 分级 + 颜色。从 osint.py 搬出以便历史台风服务复用，行为不变。"""

from __future__ import annotations


def tc_category(kmh):
    """风速 km/h → (等级, 中文, 颜色)。"""
    if kmh is None:
        return ("TC", "热带气旋", "#9fb0c0")
    try:
        kt = float(kmh) / 1.852
    except (TypeError, ValueError):
        return ("TC", "热带气旋", "#9fb0c0")
    if kt < 34:
        return ("TD", "热带低压", "#5ebaff")
    if kt < 64:
        return ("TS", "热带风暴", "#00e0d0")
    if kt < 83:
        return ("1", "一级飓风", "#ffe775")
    if kt < 96:
        return ("2", "二级飓风", "#ffc140")
    if kt < 113:
        return ("3", "三级飓风", "#ff8f20")
    if kt < 137:
        return ("4", "四级飓风", "#ff5c2e")
    return ("5", "五级飓风", "#ff3060")
