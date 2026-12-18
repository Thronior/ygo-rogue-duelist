"""Code Test Mod: Python hooks (mod_hooks.py calls on_<point>)."""


def on_content_loaded(content):
    content.PACK_BY_ID["EN-LOB"]["name"] += " (modded)"
