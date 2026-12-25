# -*- coding: utf-8 -*-
"""Pre-rendered Cairo RGBA sprites matching frontend/src/utils/cesium-icons.ts 1:1."""
from __future__ import annotations

import math
import cairo


def make_uav_sprite(size: int = 44) -> cairo.ImageSurface:
    """Photorealistic top-down quadrotor matching UAV_SVG in cesium-icons.ts."""
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(surf)
    ctx.set_antialias(cairo.ANTIALIAS_BEST)
    s = size / 48.0
    ctx.scale(s, s)

    # 4 translucent spinning propeller discs
    for cx, cy in ((10, 10), (38, 10), (10, 38), (38, 38)):
        pat = cairo.RadialGradient(cx, cy, 0.5, cx, cy, 8.8)
        pat.add_color_stop_rgba(0.0, 0.97, 0.98, 0.99, 0.12)
        pat.add_color_stop_rgba(0.6, 0.88, 0.91, 0.94, 0.35)
        pat.add_color_stop_rgba(1.0, 0.58, 0.64, 0.72, 0.62)
        ctx.new_path()
        ctx.arc(cx, cy, 8.5, 0, 2 * math.pi)
        ctx.set_source(pat); ctx.fill_preserve()
        ctx.set_source_rgba(0.39, 0.45, 0.55, 0.75); ctx.set_line_width(0.8); ctx.stroke()

    # Arms (X-frame)
    ctx.set_source_rgb(0.20, 0.25, 0.33)
    ctx.set_line_width(3.4); ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    for cx, cy in ((11, 11), (37, 11), (11, 37), (37, 37)):
        ctx.move_to(24, 24); ctx.line_to(cx, cy); ctx.stroke()

    # Motor hubs
    for cx, cy in ((10, 10), (38, 10), (10, 38), (38, 38)):
        ctx.new_path(); ctx.arc(cx, cy, 2.9, 0, 2 * math.pi)
        ctx.set_source_rgb(0.06, 0.09, 0.16); ctx.fill()

    # Central metallic body
    ctx.rectangle(16.5, 16.5, 15, 15)
    ctx.set_source_rgb(0.20, 0.26, 0.35); ctx.fill_preserve()
    ctx.set_source_rgb(0.06, 0.09, 0.16); ctx.set_line_width(1.0); ctx.stroke()

    # Cyan status LED
    ctx.new_path(); ctx.arc(24, 24, 2.2, 0, 2 * math.pi)
    ctx.set_source_rgb(0.22, 0.74, 0.97); ctx.fill()
    return surf


def make_ugv_sprite(size: int = 44) -> cairo.ImageSurface:
    """Green delivery truck matching UGV_SVG in cesium-icons.ts."""
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(surf)
    ctx.set_antialias(cairo.ANTIALIAS_BEST)
    s = size / 48.0
    ctx.scale(s, s)

    # Cargo box
    ctx.rectangle(4, 15, 31, 18)
    ctx.set_source_rgb(0.29, 0.87, 0.50); ctx.fill_preserve()
    ctx.set_source_rgb(0.09, 0.40, 0.20); ctx.set_line_width(1.8); ctx.stroke()

    # Cab
    ctx.rectangle(29, 10, 13, 13)
    ctx.set_source_rgb(0.13, 0.77, 0.37); ctx.fill_preserve()
    ctx.set_source_rgb(0.09, 0.40, 0.20); ctx.set_line_width(1.8); ctx.stroke()

    # Windshield
    ctx.rectangle(36, 12.5, 4.5, 5.5)
    ctx.set_source_rgb(0.73, 0.97, 0.82); ctx.fill()

    # Wheels
    for wx, wy in ((12, 35.5), (27, 35.5), (38, 25)):
        ctx.new_path(); ctx.arc(wx, wy, 3.0, 0, 2 * math.pi)
        ctx.set_source_rgb(0.10, 0.14, 0.20); ctx.fill()
    return surf


def make_customer_sprite(size: int = 24, delivered: bool = False) -> cairo.ImageSurface:
    """Green location pin matching CUSTOMER_SVG in cesium-icons.ts."""
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(surf)
    ctx.set_antialias(cairo.ANTIALIAS_BEST)
    s = size / 48.0
    ctx.scale(s, s)

    ctx.new_path()
    ctx.arc(24, 18, 15, math.pi * 0.85, math.pi * 2.15)
    ctx.line_to(24, 44)
    ctx.close_path()
    if delivered:
        ctx.set_source_rgb(0.06, 0.72, 0.45)
    else:
        ctx.set_source_rgb(0.13, 0.77, 0.37)
    ctx.fill_preserve()
    ctx.set_source_rgb(0.09, 0.40, 0.20)
    ctx.set_line_width(2.0); ctx.stroke()

    ctx.new_path(); ctx.arc(24, 17, 6.2, 0, 2 * math.pi)
    ctx.set_source_rgb(0.73, 0.97, 0.82); ctx.fill()
    return surf


def make_rendezvous_sprite(size: int = 28) -> cairo.ImageSurface:
    """Purple diamond matching RENDEZVOUS_SVG in cesium-icons.ts."""
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(surf)
    ctx.set_antialias(cairo.ANTIALIAS_BEST)
    s = size / 48.0
    ctx.scale(s, s)

    ctx.new_path()
    ctx.move_to(24, 4); ctx.line_to(44, 24); ctx.line_to(24, 44); ctx.line_to(4, 24)
    ctx.close_path()
    ctx.set_source_rgb(0.75, 0.52, 0.99); ctx.fill_preserve()
    ctx.set_source_rgb(0.49, 0.13, 0.81); ctx.set_line_width(2.0); ctx.stroke()

    ctx.new_path(); ctx.arc(24, 24, 8, 0, 2 * math.pi)
    ctx.set_source_rgb(0.95, 0.91, 1.0); ctx.fill_preserve()
    ctx.set_source_rgb(0.49, 0.13, 0.81); ctx.set_line_width(1.4); ctx.stroke()
    return surf
