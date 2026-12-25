# -*- coding: utf-8 -*-
"""1:1 pixel-faithful Low-Altitude Logistics Platform UI composite renderer."""
from __future__ import annotations

import math
from pathlib import Path
import cairo
import numpy as np
from PIL import Image

from frontend_icons import (
    make_customer_sprite, make_rendezvous_sprite, make_uav_sprite, make_ugv_sprite,
)

ASSETS = Path(__file__).resolve().parent / "assets"
FONT = "Microsoft YaHei"
W, H = 1920, 948


def _rrect(ctx: cairo.Context, x: float, y: float, w: float, h: float, r: float) -> None:
    ctx.new_sub_path()
    ctx.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    ctx.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    ctx.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    ctx.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    ctx.close_path()


def _fmt_time(sec: float) -> str:
    s = max(0, int(round(sec)))
    return f"{s // 3600:02d}:{(s % 3600) // 60:02d}:{s % 60:02d}"


def _draw_outlined_text(
    ctx: cairo.Context, cx: float, y: float, text: str, size: float = 12.5,
) -> None:
    ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
    ctx.set_font_size(size)
    ext = ctx.text_extents(text)
    tx = cx - ext.width / 2 - ext.x_bearing
    ctx.new_path()
    ctx.move_to(tx, y)
    ctx.text_path(text)
    ctx.set_source_rgba(0.06, 0.09, 0.14, 0.90)
    ctx.set_line_width(3.4)
    ctx.set_line_join(cairo.LINE_JOIN_ROUND)
    ctx.stroke_preserve()
    ctx.set_source_rgb(1.0, 1.0, 1.0)
    ctx.fill()


class FrontendRenderer:
    """Composites simulated fleet, trajectories & live UI panels onto the real frontend."""

    def __init__(self, scene: dict, mode: str, duration_s: float) -> None:
        self.scene = scene
        self.proj = scene["projector"]
        self.mode = mode
        self.duration_s = max(1.0, float(duration_s))

        # Load spotless 1920x948 frontend screenshot into Cairo BGRA surface
        rgb = np.array(Image.open(ASSETS / "clean_frontend_base.png").convert("RGB"))
        bgra = np.empty((H, W, 4), dtype=np.uint8)
        bgra[:, :, 0] = rgb[:, :, 2]
        bgra[:, :, 1] = rgb[:, :, 1]
        bgra[:, :, 2] = rgb[:, :, 0]
        bgra[:, :, 3] = 255
        self._base_buf = np.ascontiguousarray(bgra)
        self.base_surf = cairo.ImageSurface.create_for_data(
            memoryview(self._base_buf), cairo.FORMAT_ARGB32, W, H, W * 4,
        )

        self.sp_uav = make_uav_sprite(38)
        self.sp_ugv = make_ugv_sprite(40)
        self.sp_cust = make_customer_sprite(22, delivered=False)
        self.sp_cust_done = make_customer_sprite(22, delivered=True)
        self.sp_rv = make_rendezvous_sprite(26)

    def _blit(self, ctx: cairo.Context, sprite: cairo.ImageSurface, cx: float, cy: float) -> None:
        w, h = sprite.get_width(), sprite.get_height()
        ctx.set_source_surface(sprite, cx - w / 2.0, cy - h / 2.0)
        ctx.paint()

    def _draw_map_layer(self, ctx: cairo.Context, snap: dict) -> None:
        t_now = float(snap["t"])
        ctx.save()
        ctx.rectangle(200, 108, 1392, 840)
        ctx.clip()

        # 1. Extra customer pins (added beyond the 10 already on basemap) + delivery pulse
        for o, deliv_t in zip(self.scene["orders"], snap["order_delivered"]):
            ux, uy = self.proj.xy_to_px(o["xy"], 0.0)
            if o["draw_pin"]:
                sp = self.sp_cust_done if deliv_t is not None else self.sp_cust
                self._blit(ctx, sp, ux, uy - 10)
            if deliv_t is not None:
                age = t_now - float(deliv_t)
                if 0.0 <= age <= 8.0:
                    prog = age / 8.0
                    ctx.new_path()
                    ctx.arc(ux, uy, 8.0 + prog * 18.0, 0, 2 * math.pi)
                    ctx.set_source_rgba(0.06, 0.78, 0.45, 0.65 * (1.0 - prog))
                    ctx.set_line_width(2.4); ctx.stroke()

        # 2. Extra rendezvous purple diamonds in air_ground mode
        if self.mode == "air_ground":
            for rv in self.scene["rendezvous"]:
                if rv["draw_pin"]:
                    rx, ry = self.proj.xy_to_px(rv["xy"], 0.0)
                    self._blit(ctx, self.sp_rv, rx, ry)
                    _draw_outlined_text(ctx, rx, ry - 16, rv["name"], size=11.5)

        # 3. Trajectories: UGV green solid along real streets, UAV blue dashed in airspace
        ctx.set_line_cap(cairo.LINE_CAP_ROUND)
        ctx.set_line_join(cairo.LINE_JOIN_ROUND)
        for is_active in (False, True):
            for v in snap["vehicles"]:
                trails = [v["cur_trail"]] if is_active else v["completed_trails"]
                if v["vtype"] == "ugv":
                    ctx.set_dash([])
                    alpha = 0.95 if is_active else 0.78
                    for tr in trails:
                        if len(tr) < 2:
                            continue
                        pts = [self.proj.xy_to_px(p, 0.0) for p in tr]
                        ctx.new_path(); ctx.move_to(*pts[0])
                        for x, y in pts[1:]:
                            ctx.line_to(x, y)
                        ctx.set_source_rgba(0.08, 0.42, 0.20, alpha * 0.7)
                        ctx.set_line_width(5.2 if is_active else 3.8); ctx.stroke_preserve()
                        ctx.set_source_rgba(0.18, 0.85, 0.36, alpha)
                        ctx.set_line_width(3.0 if is_active else 2.1); ctx.stroke()
                else:
                    alt = 45.0 if v["layer"] == "L1" else 75.0
                    col = (0.12, 0.56, 1.0) if v["layer"] == "L1" else (0.01, 0.52, 0.78)
                    alpha = 0.90 if is_active else 0.45
                    ctx.set_dash([10.0, 6.0] if v["layer"] == "L1" else [7.5, 5.0])
                    ctx.set_source_rgba(col[0], col[1], col[2], alpha)
                    ctx.set_line_width(2.2 if is_active else 1.35)
                    for tr in trails:
                        if len(tr) < 2:
                            continue
                        pts = [self.proj.xy_to_px(p, alt) for p in tr]
                        ctx.new_path(); ctx.move_to(*pts[0])
                        for x, y in pts[1:]:
                            ctx.line_to(x, y)
                        ctx.stroke()
        ctx.set_dash([])

        # 4. Handoff purple pulse rings
        for hp in snap["handoff_pulses"]:
            hx, hy = self.proj.xy_to_px(hp["xy"], 0.0)
            prog = (t_now - float(hp["t"])) / 10.0
            ctx.new_path(); ctx.arc(hx, hy, 12.0 + prog * 28.0, 0, 2 * math.pi)
            ctx.set_source_rgba(0.66, 0.33, 0.97, 0.85 * (1.0 - prog))
            ctx.set_line_width(3.0); ctx.stroke()
            if prog < 0.65:
                _draw_outlined_text(ctx, hx, hy - 22, "空地交接", size=12.0)

        # 5. Active UGV & UAV icons (with Cesium ground shadow + vertical altitude line)
        for v in snap["vehicles"]:
            if v["status"] == "idle":
                continue
            gx, gy = self.proj.xy_to_px(v["pos"], 0.0)
            short = v["vid"].replace("上海-", "")
            if v["vtype"] == "ugv":
                self._blit(ctx, self.sp_ugv, gx, gy)
                _draw_outlined_text(ctx, gx, gy - 22, short, size=12.5)
            else:
                ux, uy = self.proj.xy_to_px(v["pos"], v["alt"])
                # Ground shadow ellipse + vertical altitude line
                ctx.new_path()
                ctx.save(); ctx.translate(gx, gy); ctx.scale(1.0, 0.55)
                ctx.arc(0, 0, 7.5, 0, 2 * math.pi); ctx.restore()
                ctx.set_source_rgba(0.08, 0.14, 0.25, 0.28); ctx.fill()
                ctx.set_source_rgba(0.12, 0.56, 1.0, 0.45)
                ctx.set_line_width(1.2); ctx.set_dash([3.0, 3.0])
                ctx.move_to(gx, gy); ctx.line_to(ux, uy); ctx.stroke(); ctx.set_dash([])
                self._blit(ctx, self.sp_uav, ux, uy)
                _draw_outlined_text(ctx, ux, uy - 21, short, size=12.0)

        # 6. Highlight active '轨迹线' button (Element Plus primary blue)
        _rrect(ctx, 1471, 120, 53, 25, 4)
        ctx.set_source_rgb(0.25, 0.62, 1.0); ctx.fill()
        ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
        ctx.set_font_size(12.5); ctx.set_source_rgb(1, 1, 1)
        ctx.move_to(1479, 137); ctx.show_text("轨迹线")
        ctx.restore()

    def _draw_top_chrome(self, ctx: cairo.Context, snap: dict, is_finished: bool) -> None:
        t_str = _fmt_time(snap["t"])
        header_bg = (231 / 255.0, 243 / 255.0, 252 / 255.0)

        # 1. Header top-right clock (overwrite old 00:00:30)
        ctx.rectangle(1836, 14, 72, 22)
        ctx.set_source_rgb(*header_bg); ctx.fill()
        ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
        ctx.set_font_size(13.0); ctx.set_source_rgb(0.45, 0.50, 0.58)
        ctx.move_to(1840, 29.5); ctx.show_text(t_str)

        # 2. Header top-center status pill (运行中 / 已完成)
        ctx.rectangle(975, 10, 62, 28)
        ctx.set_source_rgb(*header_bg); ctx.fill()
        _rrect(ctx, 982, 13, 48, 22, 4)
        if is_finished:
            ctx.set_source_rgb(0.94, 0.95, 0.96); ctx.fill_preserve()
            ctx.set_source_rgb(0.84, 0.86, 0.89); ctx.set_line_width(1.0); ctx.stroke()
            ctx.set_source_rgb(0.45, 0.49, 0.54)
        else:
            ctx.set_source_rgb(0.94, 0.98, 0.92); ctx.fill_preserve()
            ctx.set_source_rgb(0.82, 0.93, 0.77); ctx.set_line_width(1.0); ctx.stroke()
            ctx.set_source_rgb(0.40, 0.76, 0.23)
        ctx.set_font_size(12.0)
        ctx.move_to(988, 28.5); ctx.show_text("已完成" if is_finished else "运行中")

        # 3. Control bar status pill + bold clock
        ctx.rectangle(1560, 81, 152, 24)
        ctx.set_source_rgb(*header_bg); ctx.fill()
        _rrect(ctx, 1564, 83, 50, 21, 4)
        if is_finished:
            ctx.set_source_rgb(0.56, 0.58, 0.60); ctx.fill()
        else:
            ctx.set_source_rgb(0.40, 0.76, 0.23); ctx.fill()
        ctx.set_font_size(12.0); ctx.set_source_rgb(1, 1, 1)
        ctx.move_to(1571, 98); ctx.show_text("已完成" if is_finished else "运行中")
        ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
        ctx.set_font_size(13.5); ctx.set_source_rgb(0.18, 0.22, 0.28)
        ctx.move_to(1624, 98.5); ctx.show_text(t_str)

        # 4. Element Plus green success toast (first 12 sim seconds & final completion)
        toast_msg = None
        if float(snap["t"]) <= 12.0:
            toast_msg = "仿真已启动"
        elif is_finished:
            toast_msg = "全部订单已完成、载具已归位，仿真自动结束"
        if toast_msg:
            ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
            ctx.set_font_size(13.5)
            ext = ctx.text_extents(toast_msg)
            tw = ext.width + 48
            tx = 960 - tw / 2
            _rrect(ctx, tx, 10, tw, 32, 5)
            ctx.set_source_rgb(0.94, 0.98, 0.92); ctx.fill_preserve()
            ctx.set_source_rgb(0.82, 0.93, 0.77); ctx.set_line_width(1.0); ctx.stroke()
            ctx.new_path(); ctx.arc(tx + 20, 26, 7, 0, 2 * math.pi)
            ctx.set_source_rgb(0.40, 0.76, 0.23); ctx.fill()
            ctx.set_source_rgb(1, 1, 1); ctx.set_line_width(1.6)
            ctx.move_to(tx + 16.5, 26); ctx.line_to(tx + 19, 29); ctx.line_to(tx + 23.5, 23); ctx.stroke()
            ctx.set_source_rgb(0.40, 0.76, 0.23)
            ctx.move_to(tx + 34, 30.5); ctx.show_text(toast_msg)

    def _draw_right_panel(self, ctx: cairo.Context, snap: dict, history: list[dict]) -> None:
        # Clean panel backdrop covering x=1594..1920, y=110..948
        ctx.rectangle(1594, 110, 326, 838)
        ctx.set_source_rgb(244 / 255.0, 245 / 255.0, 248 / 255.0); ctx.fill()
        cx, cw = 1602.0, 308.0

        # --- Card 1: 实时概览 + 高度层占用 ---
        _rrect(ctx, cx, 116, cw, 294, 6)
        ctx.set_source_rgb(1, 1, 1); ctx.fill_preserve()
        ctx.set_source_rgb(0.89, 0.90, 0.93); ctx.set_line_width(1.0); ctx.stroke()
        ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
        ctx.set_font_size(14.0); ctx.set_source_rgb(0.19, 0.21, 0.25)
        ctx.move_to(cx + 12, 139); ctx.show_text("实时概览")

        pct = int(round(100.0 * snap["done_orders"] / max(1, snap["total_orders"])))
        ho_str = (
            f"{int(round(100.0 * snap['handoffs_done'] / snap['handoffs_total']))}%"
            if snap["handoffs_total"] > 0 else "—"
        )
        avg_str = f"{snap['avg_min']:.1f}min" if snap["avg_min"] > 0 else "—"
        kpis_3 = [
            (str(snap["active_uav"]), "在线 UAV"),
            (str(snap["active_ugv"]), "在线 UGV"),
            (f"{pct}%", "订单完成率"),
            (str(snap["conflicts"]), "冲突次数"),
            (str(snap["total_orders"]), "总订单数"),
            (str(snap["done_orders"]), "已完成"),
        ]
        for idx, (val, lbl) in enumerate(kpis_3):
            col, row = idx % 3, idx // 3
            bx, by, bw, bh = cx + 10 + col * 98, 148 + row * 56, 92, 50
            _rrect(ctx, bx, by, bw, bh, 5)
            ctx.set_source_rgb(0.985, 0.99, 0.995); ctx.fill_preserve()
            ctx.set_source_rgb(0.91, 0.92, 0.94); ctx.set_line_width(0.9); ctx.stroke()
            ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
            ctx.set_font_size(18.0); ctx.set_source_rgb(0.14, 0.17, 0.22)
            ext = ctx.text_extents(val)
            ctx.move_to(bx + (bw - ext.width) / 2 - ext.x_bearing, by + 25); ctx.show_text(val)
            ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
            ctx.set_font_size(11.0); ctx.set_source_rgb(0.54, 0.57, 0.62)
            ext2 = ctx.text_extents(lbl)
            ctx.move_to(bx + (bw - ext2.width) / 2 - ext2.x_bearing, by + 42); ctx.show_text(lbl)

        for col, (val, lbl) in enumerate([(ho_str, "交接成功率"), (avg_str, "平均配送时")]):
            bx, by, bw, bh = cx + 10 + col * 147, 260, 141, 48
            _rrect(ctx, bx, by, bw, bh, 5)
            ctx.set_source_rgb(0.985, 0.99, 0.995); ctx.fill_preserve()
            ctx.set_source_rgb(0.91, 0.92, 0.94); ctx.set_line_width(0.9); ctx.stroke()
            ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
            ctx.set_font_size(17.5); ctx.set_source_rgb(0.14, 0.17, 0.22)
            ext = ctx.text_extents(val)
            ctx.move_to(bx + (bw - ext.width) / 2 - ext.x_bearing, by + 24); ctx.show_text(val)
            ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
            ctx.set_font_size(11.0); ctx.set_source_rgb(0.54, 0.57, 0.62)
            ext2 = ctx.text_extents(lbl)
            ctx.move_to(bx + (bw - ext2.width) / 2 - ext2.x_bearing, by + 41); ctx.show_text(lbl)

        # Airspace layer occupancy
        ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
        ctx.set_font_size(12.5); ctx.set_source_rgb(0.25, 0.28, 0.33)
        ctx.move_to(cx + 12, 326); ctx.show_text("高度层占用")
        layers = [
            ("上海空域层-L0", 0), ("上海空域层-L1", snap["l1_air"]),
            ("上海空域层-L2", snap["l2_air"]), ("上海空域层-L3", 0),
        ]
        ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
        ctx.set_font_size(11.5)
        for i, (lname, cnt) in enumerate(layers):
            ly = 345 + i * 19
            ctx.set_source_rgb(0.42, 0.46, 0.52); ctx.move_to(cx + 14, ly); ctx.show_text(lname)
            txt = f"{cnt} 架"
            ext = ctx.text_extents(txt)
            ctx.set_source_rgb(0.15, 0.45, 0.85) if cnt > 0 else ctx.set_source_rgb(0.35, 0.39, 0.45)
            ctx.move_to(cx + cw - 14 - ext.width - ext.x_bearing, ly); ctx.show_text(txt)

        # --- Card 2: 配送趋势 (live ECharts-style dual line chart) ---
        cy2, ch2 = 420.0, 152.0
        _rrect(ctx, cx, cy2, cw, ch2, 6)
        ctx.set_source_rgb(1, 1, 1); ctx.fill_preserve()
        ctx.set_source_rgb(0.89, 0.90, 0.93); ctx.set_line_width(1.0); ctx.stroke()
        ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
        ctx.set_font_size(13.5); ctx.set_source_rgb(0.19, 0.21, 0.25)
        ctx.move_to(cx + 12, cy2 + 22); ctx.show_text("配送趋势")

        # Legend: 活跃 UAV (blue) & 活跃 UGV (green)
        ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
        ctx.set_font_size(11.0)
        for lx, col, name in ((cx + 146, (0.23, 0.51, 0.96), "活跃 UAV"), (cx + 224, (0.18, 0.78, 0.35), "活跃 UGV")):
            ctx.set_source_rgb(*col); ctx.set_line_width(2.0)
            ctx.move_to(lx, cy2 + 18); ctx.line_to(lx + 14, cy2 + 18); ctx.stroke()
            ctx.new_path(); ctx.arc(lx + 7, cy2 + 18, 3.0, 0, 2 * math.pi)
            ctx.set_source_rgb(1, 1, 1); ctx.fill_preserve(); ctx.set_source_rgb(*col); ctx.stroke()
            ctx.set_source_rgb(0.35, 0.39, 0.45); ctx.move_to(lx + 18, cy2 + 22); ctx.show_text(name)

        # Chart plot area
        gx, gy, gw, gh = cx + 34, cy2 + 36, cw - 48, 92.0
        y_max = 10.0
        ctx.set_font_size(10.0)
        for v_tick in (0, 5, 10):
            py = gy + gh - (v_tick / y_max) * gh
            ctx.set_source_rgb(0.92, 0.93, 0.95); ctx.set_line_width(0.8)
            ctx.move_to(gx, py); ctx.line_to(gx + gw, py); ctx.stroke()
            ctx.set_source_rgb(0.55, 0.58, 0.64)
            ctx.move_to(cx + 12, py + 3.5); ctx.show_text(f"{v_tick:2d}")
        if len(history) >= 2:
            # Plot live-growing series across total simulation horizon
            for key, col in (("active_uav", (0.23, 0.51, 0.96)), ("active_ugv", (0.18, 0.78, 0.35))):
                pts = [
                    (gx + min(1.0, float(h["t"]) / self.duration_s) * gw,
                     gy + gh - min(1.0, float(h[key]) / y_max) * gh)
                    for h in history
                ]
                ctx.new_path(); ctx.move_to(*pts[0])
                for px, py in pts[1:]:
                    ctx.line_to(px, py)
                ctx.set_source_rgb(*col); ctx.set_line_width(2.0); ctx.stroke()
                ctx.new_path(); ctx.arc(pts[-1][0], pts[-1][1], 3.2, 0, 2 * math.pi)
                ctx.set_source_rgb(*col); ctx.fill()
        # X-axis time ticks
        for frac in (0.0, 0.5, 1.0):
            lbl = f"T{int(round(self.duration_s * frac))}"
            ctx.set_source_rgb(0.55, 0.58, 0.64)
            ctx.move_to(gx + frac * gw - (14 if frac > 0.8 else 6), gy + gh + 15); ctx.show_text(lbl)

        # --- Card 3: 任务列表 ---
        cy3, ch3 = 582.0, 358.0
        _rrect(ctx, cx, cy3, cw, ch3, 6)
        ctx.set_source_rgb(1, 1, 1); ctx.fill_preserve()
        ctx.set_source_rgb(0.89, 0.90, 0.93); ctx.set_line_width(1.0); ctx.stroke()
        ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
        ctx.set_font_size(13.5); ctx.set_source_rgb(0.19, 0.21, 0.25)
        ctx.move_to(cx + 12, cy3 + 23); ctx.show_text("任务列表")

        badge_txt = f"{snap['total_orders']} 笔订单" if self.mode == "multi_uav" else f"{snap['total_orders']} 单 · {snap['handoffs_total']} 空地协同"
        _rrect(ctx, cx + 76, cy3 + 9, 134 if self.mode == "air_ground" else 68, 20, 4)
        ctx.set_source_rgb(0.92, 0.96, 1.0); ctx.fill()
        ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
        ctx.set_font_size(11.0); ctx.set_source_rgb(0.25, 0.62, 1.0)
        ctx.move_to(cx + 84, cy3 + 23); ctx.show_text(badge_txt)

        y_cur = cy3 + 38
        for card in snap["task_cards"][:3]:
            n_steps = len(card["steps"])
            card_h = 28 + n_steps * 19
            if y_cur + card_h > cy3 + ch3 - 6:
                break
            _rrect(ctx, cx + 10, y_cur, cw - 20, card_h, 5)
            ctx.set_source_rgb(0.99, 0.995, 1.0); ctx.fill_preserve()
            ctx.set_source_rgb(0.90, 0.92, 0.95); ctx.set_line_width(0.9); ctx.stroke()

            ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
            ctx.set_font_size(11.5); ctx.set_source_rgb(0.18, 0.21, 0.26)
            ctx.move_to(cx + 18, y_cur + 17); ctx.show_text(f"{card['id']}  ({card['demand_kg']:.1f}kg)")

            st = card["status"]
            st_col = (0.40, 0.76, 0.23) if st == "completed" else ((0.25, 0.62, 1.0) if st == "in_transit" else (0.90, 0.64, 0.24))
            st_bg = (0.94, 0.98, 0.92) if st == "completed" else ((0.92, 0.96, 1.0) if st == "in_transit" else (0.99, 0.96, 0.91))
            _rrect(ctx, cx + cw - 78, y_cur + 4, 62, 17, 3)
            ctx.set_source_rgb(*st_bg); ctx.fill()
            ctx.select_font_face(FONT, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
            ctx.set_font_size(10.0); ctx.set_source_rgb(*st_col)
            ctx.move_to(cx + cw - 72, y_cur + 16); ctx.show_text(st)

            for si, (kind, actor, s_st) in enumerate(card["steps"], start=1):
                sy = y_cur + 35 + (si - 1) * 19
                ctx.set_font_size(10.5); ctx.set_source_rgb(0.45, 0.49, 0.55)
                ctx.move_to(cx + 18, sy); ctx.show_text(f"{si}.")
                # Kind tag
                _rrect(ctx, cx + 34, sy - 11, 34, 15, 3)
                k_bg = (0.95, 0.92, 1.0) if kind == "交接" else ((0.92, 0.98, 0.93) if kind == "陆运" else (0.92, 0.96, 1.0))
                k_fg = (0.55, 0.25, 0.85) if kind == "交接" else ((0.15, 0.65, 0.30) if kind == "陆运" else (0.20, 0.55, 0.95))
                ctx.set_source_rgb(*k_bg); ctx.fill()
                ctx.set_source_rgb(*k_fg); ctx.move_to(cx + 40, sy); ctx.show_text(kind)
                # Actor name
                ctx.set_source_rgb(0.32, 0.36, 0.42)
                ctx.move_to(cx + 76, sy); ctx.show_text(actor.replace("上海-", ""))
                # Step status tag
                s_bg = (0.94, 0.98, 0.92) if s_st == "已完成" else ((0.99, 0.95, 0.88) if s_st in ("执行中", "等待中") else (0.95, 0.96, 0.97))
                s_fg = (0.40, 0.76, 0.23) if s_st == "已完成" else ((0.88, 0.58, 0.14) if s_st in ("执行中", "等待中") else (0.55, 0.58, 0.63))
                _rrect(ctx, cx + 190, sy - 11, 46, 15, 3)
                ctx.set_source_rgb(*s_bg); ctx.fill()
                ctx.set_source_rgb(*s_fg); ctx.move_to(cx + 197, sy); ctx.show_text(s_st)
            y_cur += card_h + 7

    def render_frame(self, snap: dict, history: list[dict], is_finished: bool = False) -> Image.Image:
        surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
        ctx = cairo.Context(surf)
        ctx.set_antialias(cairo.ANTIALIAS_BEST)
        ctx.set_source_surface(self.base_surf, 0, 0)
        ctx.paint()

        self._draw_map_layer(ctx, snap)
        self._draw_top_chrome(ctx, snap, is_finished)
        self._draw_right_panel(ctx, snap, history)

        buf = np.frombuffer(surf.get_data(), dtype=np.uint8).reshape((H, W, 4))
        rgb = buf[:, :, [2, 1, 0]].copy()
        return Image.fromarray(rgb, mode="RGB")
