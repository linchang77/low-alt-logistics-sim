# -*- coding: utf-8 -*-
"""Publication/PPT-grade Cairo vector renderer for multi-UAV delivery frames."""
from __future__ import annotations

import math
import cairo
import numpy as np
from PIL import Image

W, H = 1200, 860
MAP_BOX = (22, 18, 1156, 704)      # x, y, w, h
LEGEND_BOX = (22, 736, 1156, 106)  # x, y, w, h
FONT_FAMILY = "Microsoft YaHei"

# Palette aligned with the reference PPT figure
C_BG = (1.0, 1.0, 1.0)
C_BORDER = (0.73, 0.77, 0.82)
C_TEXT = (0.12, 0.16, 0.22)
C_ROAD_MAIN = (0.56, 0.61, 0.67)
C_ROAD_SUB = (0.67, 0.71, 0.76)
C_BLDG_FILL = (0.83, 0.87, 0.91)
C_BLDG_TALL = (0.74, 0.79, 0.86)
C_BLDG_STROKE = (0.56, 0.62, 0.69)
C_NFZ_FILL = (0.94, 0.27, 0.27, 0.19)
C_NFZ_STROKE = (0.86, 0.15, 0.15)
C_DEPOT = (0.75, 0.11, 0.13)
C_L1 = (0.83, 0.39, 0.11)   # Burnt orange dashed (45 m heavy layer)
C_L2 = (0.07, 0.51, 0.64)   # Ocean teal dashed (75 m fast layer)
C_ORD_PEND = (0.55, 0.36, 0.96)
C_ORD_DONE = (0.06, 0.72, 0.45)
C_ORD_DONE_EDGE = (0.04, 0.37, 0.27)
C_PROGRESS = (0.07, 0.72, 0.50)


def _rounded_rect(ctx: cairo.Context, x: float, y: float, w: float, h: float, r: float) -> None:
    ctx.new_sub_path()
    ctx.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    ctx.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    ctx.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    ctx.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    ctx.close_path()


class MultiUAVRenderer:
    """Renders high-DPI anti-aliased frames with cached static basemap."""

    def __init__(self, scene: dict, total_duration_s: float) -> None:
        self.scene = scene
        self.total_duration_s = max(1.0, float(total_duration_s))
        min_x, max_x, min_y, max_y = scene["bbox"]
        mx, my, mw, mh = MAP_BOX
        # Reserve breathing room inside map frame (extra top space for HUD)
        pad_l, pad_r, pad_t, pad_b = 58.0, 56.0, 96.0, 44.0
        span_x = max(1.0, max_x - min_x)
        span_y = max(1.0, max_y - min_y)
        self.scale = min((mw - pad_l - pad_r) / span_x, (mh - pad_t - pad_b) / span_y)
        draw_w = span_x * self.scale
        draw_h = span_y * self.scale
        self.ox = mx + pad_l + (mw - pad_l - pad_r - draw_w) * 0.5 - min_x * self.scale
        self.oy = my + mh - pad_b - (mh - pad_t - pad_b - draw_h) * 0.5 + min_y * self.scale
        self.base_surface = self._build_basemap()

    def proj(self, xy: tuple[float, float]) -> tuple[float, float]:
        return (self.ox + xy[0] * self.scale, self.oy - xy[1] * self.scale)

    def _build_basemap(self) -> cairo.ImageSurface:
        surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
        ctx = cairo.Context(surf)
        ctx.set_antialias(cairo.ANTIALIAS_BEST)
        ctx.set_source_rgb(*C_BG)
        ctx.paint()

        # Map & Legend outer rounded cards
        for box in (MAP_BOX, LEGEND_BOX):
            _rounded_rect(ctx, *box, 10)
            ctx.set_source_rgb(1, 1, 1)
            ctx.fill_preserve()
            ctx.set_source_rgb(*C_BORDER)
            ctx.set_line_width(1.3)
            ctx.stroke()

        # Clip geographic layers strictly inside MAP_BOX
        ctx.save()
        _rounded_rect(ctx, MAP_BOX[0] + 2, MAP_BOX[1] + 2, MAP_BOX[2] - 4, MAP_BOX[3] - 4, 8)
        ctx.clip()

        # 1. Real OSM roads
        ctx.set_line_cap(cairo.LINE_CAP_ROUND)
        ctx.set_line_join(cairo.LINE_JOIN_ROUND)
        for r in self.scene["roads"]:
            pts = [self.proj(p) for p in r["pts"]]
            if len(pts) < 2:
                continue
            hw = r["highway"]
            is_main = hw in ("primary", "trunk", "motorway", "secondary")
            ctx.move_to(*pts[0])
            for x, y in pts[1:]:
                ctx.line_to(x, y)
            ctx.set_source_rgb(*(C_ROAD_MAIN if is_main else C_ROAD_SUB))
            ctx.set_line_width(2.0 if is_main else 1.25)
            ctx.stroke()

        # 2. Real OSM 3D building footprints (81)
        for b in self.scene["buildings"]:
            pts = [self.proj(p) for p in b["poly"]]
            if len(pts) < 3:
                continue
            ctx.move_to(*pts[0])
            for x, y in pts[1:]:
                ctx.line_to(x, y)
            ctx.close_path()
            is_tall = b["height_m"] > 40.0
            ctx.set_source_rgb(*(C_BLDG_TALL if is_tall else C_BLDG_FILL))
            ctx.fill_preserve()
            ctx.set_source_rgb(*C_BLDG_STROKE)
            ctx.set_line_width(1.1 if is_tall else 0.85)
            ctx.stroke()

        # 3. Low-altitude No-Fly Zones (4)
        for z in self.scene["nfzs"]:
            pts = [self.proj(p) for p in z["poly"]]
            if len(pts) < 3:
                continue
            ctx.move_to(*pts[0])
            for x, y in pts[1:]:
                ctx.line_to(x, y)
            ctx.close_path()
            ctx.set_source_rgba(*C_NFZ_FILL)
            ctx.fill_preserve()
            ctx.set_source_rgb(*C_NFZ_STROKE)
            ctx.set_line_width(2.0)
            ctx.set_dash([7.0, 4.0])
            ctx.stroke()
            ctx.set_dash([])
        ctx.restore()

        self._draw_north_arrow(ctx)
        self._draw_scale_bar(ctx)
        self._draw_legend(ctx)
        return surf

    def _draw_north_arrow(self, ctx: cairo.Context) -> None:
        cx, top_y = 1134.0, 58.0
        ctx.select_font_face(FONT_FAMILY, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
        ctx.set_font_size(19)
        ext = ctx.text_extents("N")
        ctx.set_source_rgb(*C_TEXT)
        ctx.move_to(cx - ext.width / 2 - ext.x_bearing, top_y)
        ctx.show_text("N")
        # Vertical shaft & filled arrow head
        ctx.set_line_width(2.2)
        ctx.move_to(cx, top_y + 62)
        ctx.line_to(cx, top_y + 14)
        ctx.stroke()
        ctx.move_to(cx, top_y + 8)
        ctx.line_to(cx - 5.5, top_y + 21)
        ctx.line_to(cx + 5.5, top_y + 21)
        ctx.close_path()
        ctx.fill()

    def _draw_scale_bar(self, ctx: cairo.Context) -> None:
        bar_m = 200
        bar_px = bar_m * self.scale
        x0, y0 = 60.0, 684.0
        ctx.set_source_rgb(*C_TEXT)
        ctx.set_line_width(2.3)
        ctx.move_to(x0, y0)
        ctx.line_to(x0 + bar_px, y0)
        ctx.move_to(x0, y0 - 7)
        ctx.line_to(x0, y0 + 7)
        ctx.move_to(x0 + bar_px, y0 - 7)
        ctx.line_to(x0 + bar_px, y0 + 7)
        ctx.stroke()
        ctx.select_font_face(FONT_FAMILY, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
        ctx.set_font_size(15)
        label = f"{bar_m} m"
        ext = ctx.text_extents(label)
        ctx.move_to(x0 + (bar_px - ext.width) / 2 - ext.x_bearing, y0 - 12)
        ctx.show_text(label)

    def _draw_uav_icon(
        self, ctx: cairo.Context, x: float, y: float, angle: float,
        color: tuple[float, float, float], size: float = 8.0,
    ) -> None:
        # Screen Y is downward, simulation Y is upward -> negate angle
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(-angle)
        ctx.move_to(size * 1.15, 0.0)
        ctx.line_to(-size * 0.85, -size * 0.72)
        ctx.line_to(-size * 0.42, 0.0)
        ctx.line_to(-size * 0.85, size * 0.72)
        ctx.close_path()
        ctx.set_source_rgb(1.0, 1.0, 1.0)
        ctx.set_line_width(3.0)
        ctx.stroke_preserve()
        ctx.set_source_rgb(*color)
        ctx.fill()
        ctx.restore()

    def _draw_legend(self, ctx: cairo.Context) -> None:
        cols = [62.0, 355.0, 650.0, 930.0]
        r1, r2 = 770.0, 815.0
        ctx.select_font_face(FONT_FAMILY, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
        ctx.set_font_size(15.5)

        def draw_label(x: float, y: float, text: str) -> None:
            ctx.set_source_rgb(*C_TEXT)
            ctx.move_to(x, y + 5.5)
            ctx.show_text(text)

        # Row 1 Col 1: L1 heavy UAV dashed orange
        ctx.set_source_rgb(*C_L1); ctx.set_line_width(2.4); ctx.set_dash([8, 4])
        ctx.move_to(cols[0], r1); ctx.line_to(cols[0] + 44, r1); ctx.stroke(); ctx.set_dash([])
        draw_label(cols[0] + 54, r1, "重载无人机 (45 m 层, ×5)")

        # Row 1 Col 2: L2 fast UAV dashed teal
        ctx.set_source_rgb(*C_L2); ctx.set_line_width(2.4); ctx.set_dash([7, 4])
        ctx.move_to(cols[1], r1); ctx.line_to(cols[1] + 44, r1); ctx.stroke(); ctx.set_dash([])
        draw_label(cols[1] + 54, r1, "高速无人机 (75 m 层, ×5)")

        # Row 1 Col 3: Active UAV icon
        self._draw_uav_icon(ctx, cols[2] + 12, r1, 0.0, C_L1, size=6.5)
        self._draw_uav_icon(ctx, cols[2] + 32, r1, 0.0, C_L2, size=6.5)
        draw_label(cols[2] + 50, r1, "无人机实时位置 (10)")

        # Row 1 Col 4: Depot red square
        ctx.rectangle(cols[3] + 12, r1 - 7.5, 15, 15)
        ctx.set_source_rgb(*C_DEPOT); ctx.fill_preserve()
        ctx.set_source_rgb(*C_TEXT); ctx.set_line_width(1.4); ctx.stroke()
        draw_label(cols[3] + 42, r1, "集散仓 (人民广场)")

        # Row 2 Col 1: Pending / Fulfilled orders
        ctx.new_path()
        ctx.arc(cols[0] + 10, r2, 5.5, 0, 2 * math.pi)
        ctx.set_source_rgb(1, 1, 1); ctx.fill_preserve()
        ctx.set_source_rgb(*C_ORD_PEND); ctx.set_line_width(2.0); ctx.stroke()
        ctx.new_path()
        ctx.arc(cols[0] + 28, r2, 5.8, 0, 2 * math.pi)
        ctx.set_source_rgb(*C_ORD_DONE); ctx.fill_preserve()
        ctx.set_source_rgb(*C_ORD_DONE_EDGE); ctx.set_line_width(1.2); ctx.stroke()
        draw_label(cols[0] + 54, r2, f"待派 / 已达订单 ({len(self.scene['orders'])})")

        # Row 2 Col 2: Buildings
        ctx.rectangle(cols[1] + 10, r2 - 7.5, 22, 15)
        ctx.set_source_rgb(*C_BLDG_FILL); ctx.fill_preserve()
        ctx.set_source_rgb(*C_BLDG_STROKE); ctx.set_line_width(1.1); ctx.stroke()
        draw_label(cols[1] + 54, r2, f"三维建筑群 ({len(self.scene['buildings'])})")

        # Row 2 Col 3: No-fly zones
        ctx.rectangle(cols[2] + 10, r2 - 7.5, 24, 15)
        ctx.set_source_rgba(*C_NFZ_FILL); ctx.fill_preserve()
        ctx.set_source_rgb(*C_NFZ_STROKE); ctx.set_line_width(1.7); ctx.set_dash([5, 3]); ctx.stroke()
        ctx.set_dash([])
        draw_label(cols[2] + 50, r2, f"低空禁飞区 ({len(self.scene['nfzs'])})")

        # Row 2 Col 4: OSM Road network
        ctx.set_source_rgb(*C_ROAD_MAIN); ctx.set_line_width(2.3)
        ctx.move_to(cols[3] + 6, r2); ctx.line_to(cols[3] + 34, r2); ctx.stroke()
        draw_label(cols[3] + 42, r2, f"城市实测路网 ({len(self.scene['roads'])})")

    def render_frame(self, snap: dict) -> Image.Image:
        surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
        ctx = cairo.Context(surf)
        ctx.set_antialias(cairo.ANTIALIAS_BEST)
        ctx.set_source_surface(self.base_surface, 0, 0)
        ctx.paint()

        t_now = float(snap["t"])
        ctx.save()
        _rounded_rect(ctx, MAP_BOX[0] + 2, MAP_BOX[1] + 2, MAP_BOX[2] - 4, MAP_BOX[3] - 4, 8)
        ctx.clip()

        # 1. Completed & active UAV trajectories (L1 orange dashed, L2 teal dashed)
        ctx.set_line_cap(cairo.LINE_CAP_ROUND)
        ctx.set_line_join(cairo.LINE_JOIN_ROUND)
        for pass_active in (False, True):
            for u in snap["uavs"]:
                col = C_L1 if u["layer"] == "L1" else C_L2
                dash = [9.5, 6.0] if u["layer"] == "L1" else [8.5, 5.5]
                trails = [u["cur_trail"]] if pass_active else u["completed_trails"]
                alpha = 0.96 if pass_active else 0.74
                width = 2.05 if pass_active else 1.4
                ctx.set_source_rgba(col[0], col[1], col[2], alpha)
                ctx.set_line_width(width)
                ctx.set_dash(dash)
                for tr in trails:
                    if len(tr) < 2:
                        continue
                    pts = [self.proj(p) for p in tr]
                    ctx.move_to(*pts[0])
                    for x, y in pts[1:]:
                        ctx.line_to(x, y)
                    ctx.stroke()
        ctx.set_dash([])

        # 2. Orders (pending hollow purple -> delivered green + subtle pulse)
        for o, deliv_t in zip(self.scene["orders"], snap["order_states"]):
            x, y = self.proj(o["xy"])
            ctx.new_path()
            if deliv_t is None:
                ctx.arc(x, y, 5.2, 0, 2 * math.pi)
                ctx.set_source_rgb(1, 1, 1); ctx.fill_preserve()
                ctx.set_source_rgb(*C_ORD_PEND); ctx.set_line_width(2.0); ctx.stroke()
            else:
                age = t_now - float(deliv_t)
                if 0.0 <= age <= 10.0:
                    prog = age / 10.0
                    ctx.arc(x, y, 6.0 + prog * 13.0, 0, 2 * math.pi)
                    ctx.set_source_rgba(0.06, 0.72, 0.45, 0.55 * (1.0 - prog))
                    ctx.set_line_width(2.0); ctx.stroke()
                    ctx.new_path()
                ctx.arc(x, y, 5.4, 0, 2 * math.pi)
                ctx.set_source_rgb(*C_ORD_DONE); ctx.fill_preserve()
                ctx.set_source_rgb(*C_ORD_DONE_EDGE); ctx.set_line_width(1.2); ctx.stroke()

        # 3. Depot square (drawn cleanly above trails)
        dx, dy = self.proj(self.scene["depot"])
        ctx.rectangle(dx - 8.5, dy - 8.5, 17, 17)
        ctx.set_source_rgb(*C_DEPOT); ctx.fill_preserve()
        ctx.set_source_rgb(*C_TEXT); ctx.set_line_width(1.6); ctx.stroke()

        # 4. Active airborne UAV markers
        for u in snap["uavs"]:
            if u["status"] == "idle":
                continue
            ux, uy = self.proj(u["pos"])
            col = C_L1 if u["layer"] == "L1" else C_L2
            if u["status"] == "service":
                ctx.new_path()
                ctx.arc(ux, uy, 11.5, 0, 2 * math.pi)
                ctx.set_source_rgba(col[0], col[1], col[2], 0.35)
                ctx.set_line_width(2.0); ctx.stroke()
            self._draw_uav_icon(ctx, ux, uy, u["heading"], col, size=8.0)
        ctx.restore()

        # 5. Top-left HUD card with fixed anchors (zero horizontal jitter)
        self._draw_hud(ctx, snap)

        # Convert Cairo BGRA -> Pillow RGB
        buf = np.frombuffer(surf.get_data(), dtype=np.uint8).reshape((H, W, 4))
        rgb = buf[:, :, [2, 1, 0]].copy()
        return Image.fromarray(rgb, mode="RGB")

    def _draw_hud(self, ctx: cairo.Context, snap: dict) -> None:
        hx, hy, hw, hh = 42.0, 34.0, 566.0, 66.0
        _rounded_rect(ctx, hx, hy, hw, hh, 8)
        ctx.set_source_rgba(1.0, 1.0, 1.0, 0.95)
        ctx.fill_preserve()
        ctx.set_source_rgb(*C_BORDER)
        ctx.set_line_width(1.2)
        ctx.stroke()

        t_int = int(round(snap["t"]))
        tot_int = int(round(self.total_duration_s))
        done = int(snap["delivered_count"])
        total = len(self.scene["orders"])
        conf = int(snap["conflicts"])

        ctx.select_font_face(FONT_FAMILY, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
        ctx.set_font_size(16.5)
        ctx.set_source_rgb(*C_TEXT)
        ty = hy + 28.0
        ctx.move_to(hx + 16, ty)
        ctx.show_text(f"仿真时间 t = {t_int:3d} / {tot_int:3d} s")
        ctx.set_source_rgb(0.62, 0.67, 0.73)
        ctx.move_to(hx + 236, ty); ctx.show_text("|")
        ctx.set_source_rgb(*C_TEXT)
        ctx.move_to(hx + 252, ty)
        ctx.show_text(f"已履约订单: {done:2d} / {total:2d}")
        ctx.set_source_rgb(0.62, 0.67, 0.73)
        ctx.move_to(hx + 422, ty); ctx.show_text("|")
        ctx.set_source_rgb(*C_TEXT)
        ctx.move_to(hx + 438, ty)
        ctx.show_text(f"空域冲突: {conf} 次")

        # Progress bar
        px, py, pw, ph = hx + 16, hy + 46, hw - 32, 6.5
        _rounded_rect(ctx, px, py, pw, ph, 3.2)
        ctx.set_source_rgb(0.89, 0.92, 0.95)
        ctx.fill()
        ratio = max(0.0, min(1.0, float(snap["t"]) / self.total_duration_s))
        if ratio > 0.005:
            _rounded_rect(ctx, px, py, max(6.5, pw * ratio), ph, 3.2)
            ctx.set_source_rgb(*C_PROGRESS)
            ctx.fill()
