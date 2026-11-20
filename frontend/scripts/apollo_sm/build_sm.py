#!/usr/bin/env python3
"""
build_sm.py — Procedural Apollo 13 Service Module (SM) Generator (Pure Python + NumPy)
Round 4 (Final Polished Production Release):
  - Eliminated residual painter's-algorithm sliver artifacts on intact nominal cylinder panels
    and SPS bell nozzle (refined axial subdivision, increased wall clearance, cleanly inset
    Nozzle_inner_carbon liner).
  - Replaced separated edge flaps with a continuous ragged torn-metal perimeter lip plus
    asymmetric frayed aluminum tabs (inward/outward bends) seamlessly welded to the tear curve.
  - Upgraded CM-SM umbilical fairing to a multi-station chamfered/sloped aerodynamic housing,
    and RCS pods to beveled housings with crisp thruster bells.
  - Cleaned exposed Sector 4 bulkhead stiffener ribs (zero coplanar overlap) and enriched
    mid-lower blast debris cluster & aft heat shield diagonal torn blanket flap to match AS13-59-8500.
  - Pure Python Z-up glTF 2.0 (.glb) & Wavefront (.obj) exporter + full mesh self-audit.

Usage:
  python3 build_sm.py --out-dir output --variants web_a13 web_nom hi_a13
"""

import argparse
import json
import math
import os
import struct
from collections import defaultdict
import numpy as np

# =============================================================================
# CENTRALIZED DIMENSIONS & PARAMETERS (Meters / Degrees)
# =============================================================================
PARAMS = {
    "seed": 13041970,  # Fixed deterministic random seed (Apollo 13)

    # Main cylinder hull
    "hull_radius": 1.950,          # Outer diameter = 3.90 m (SPEC: 3.9 m +-3%)
    "hull_wall_thick": 0.082,      # Robust wall thickness prevents grazing-angle inner-wall bleed
    "hull_z_aft": 0.000,           # Aft bulkhead reference plane
    "hull_z_fwd": 4.540,           # Top of main cylindrical shell
    "fwd_ring_z_top": 4.685,       # Top of forward CM interface compression pads (SPEC: +4.69)
    "tunnel_radius": 0.560,        # Central structural tunnel radius

    # Radiators (strictly outside hull_radius for zero interpenetration)
    "eps_z0": 3.880,               # Upper EPS white radiator band
    "eps_z1": 4.420,
    "ecs_z0": 0.340,               # Lower ECS white radiator band
    "ecs_z1": 1.480,
    "radiator_r_in": 1.956,
    "radiator_r_out": 1.972,

    # CM-SM Umbilical fairing (aligned directly above -45 deg RCS quad per AS13-59-8500)
    "umbilical_az_deg": -44.0,
    "umbilical_z0": 3.820,
    "umbilical_z1": 4.820,         # Total axial length ~7.63 m (+1.7% of 7.5 m SPEC)
    "umbilical_width": 0.340,
    "umbilical_depth": 0.285,

    # Aft heat shield dome (prominent convex dome in AS13-59-8500 & web09)
    "aft_dome_r_outer": 1.948,
    "aft_dome_r_inner": 0.620,
    "aft_dome_z_outer": 0.000,
    "aft_dome_z_inner": -0.485,

    # SPS Main Engine (z = 0 down to -2.80 m)
    "sps_z_mount": -0.320,
    "sps_z_throat": -0.680,
    "sps_r_throat": 0.310,
    "sps_z_exit": -2.800,          # SPEC: -2.80 m
    "sps_r_exit": 1.255,           # Bell nozzle exit radius (~2.51 m dia)
    "sps_wall_thick": 0.044,

    # RCS Quad Pods (4 groups at +-45, +-135 deg)
    "rcs_az_degs": [-45.0, 45.0, 135.0, -135.0],
    "rcs_z": 3.420,
    "rcs_pod_w": 0.320,
    "rcs_pod_h": 0.540,
    "rcs_pod_d": 0.145,

    # S-Band High Gain Antenna (4-dish cloverleaf, aft-mounted)
    "hga_mount_az_deg": -128.0,
    "hga_mount_z": -0.100,
    "hga_dish_r": 0.380,

    # Sector 4 Breach (Damaged state, centered at +X, az = 0 deg)
    "breach_z_min": 0.150,
    "breach_z_max": 4.250,
}

# Material PBR definitions (baseColorFactor RGBA, metallic, roughness)
MATERIALS = {
    "Aluminium_satin":       {"color": [0.74, 0.76, 0.79, 1.0], "metallic": 0.78, "roughness": 0.32},
    "White_painted_radiator":{"color": [0.91, 0.92, 0.93, 1.0], "metallic": 0.08, "roughness": 0.42},
    "Polyimide_gold":        {"color": [0.83, 0.62, 0.18, 1.0], "metallic": 0.85, "roughness": 0.28},
    "Exposed_structure":     {"color": [0.42, 0.45, 0.49, 1.0], "metallic": 0.62, "roughness": 0.50},
    "Engine_graphite":       {"color": [0.22, 0.23, 0.25, 1.0], "metallic": 0.35, "roughness": 0.55},
    "Nozzle_inner_carbon":   {"color": [0.10, 0.10, 0.12, 1.0], "metallic": 0.15, "roughness": 0.75},
    "Damaged_interior":      {"color": [0.68, 0.56, 0.34, 1.0], "metallic": 0.55, "roughness": 0.48},
}


# =============================================================================
# LOW-LEVEL MESH BUILDER & GEOMETRY PRIMITIVES (OUTWARD-ORIENTED, CLEAN)
# =============================================================================
class MeshCollector:
    """Collects triangle meshes grouped by material/object name."""

    def __init__(self):
        self._verts = defaultdict(list)
        self._faces = defaultdict(list)
        self._counts = defaultdict(int)

    def add(self, name, V, F):
        V = np.asarray(V, dtype=np.float64)
        F = np.asarray(F, dtype=np.int32)
        if len(V) == 0 or len(F) == 0:
            return
        a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
        area2 = np.linalg.norm(np.cross(b - a, c - a), axis=1)
        valid = area2 > 1e-10
        F = F[valid]
        if len(F) == 0:
            return
        off = self._counts[name]
        self._verts[name].append(V)
        self._faces[name].append(F + off)
        self._counts[name] += len(V)

    def finalize(self):
        out = {}
        for name in list(self._verts.keys()):
            if not self._faces[name]:
                continue
            V = np.vstack(self._verts[name])
            F = np.vstack(self._faces[name])
            used = np.unique(F)
            remap = np.full(len(V), -1, dtype=np.int32)
            remap[used] = np.arange(len(used), dtype=np.int32)
            out[name] = (V[used], remap[F])
        return out


def _rot_z(angle_rad):
    c, s = math.cos(angle_rad), math.sin(angle_rad)
    return np.array([[c, -s, 0.0], [s, c, 0.0], [0.0, 0.0, 1.0]])


def _rot_euler(rx_deg, ry_deg, rz_deg):
    cx, sx = math.cos(math.radians(rx_deg)), math.sin(math.radians(rx_deg))
    cy, sy = math.cos(math.radians(ry_deg)), math.sin(math.radians(ry_deg))
    cz, sz = math.cos(math.radians(rz_deg)), math.sin(math.radians(rz_deg))
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Rz @ Ry @ Rx


def _frame_from_dir(direction):
    w = np.asarray(direction, dtype=np.float64)
    w = w / (np.linalg.norm(w) + 1e-12)
    ref = np.array([0.0, 0.0, 1.0]) if abs(w[2]) < 0.9 else np.array([1.0, 0.0, 0.0])
    u = np.cross(ref, w)
    u /= np.linalg.norm(u)
    v = np.cross(w, u)
    return u, v, w


def make_box(size, center=(0, 0, 0), rot=None):
    sx, sy, sz = size
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    V = np.array([
        [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
        [-hx, -hy,  hz], [hx, -hy,  hz], [hx, hy,  hz], [-hx, hy,  hz],
    ], dtype=np.float64)
    F = np.array([
        [0, 3, 2], [0, 2, 1],
        [4, 5, 6], [4, 6, 7],
        [0, 1, 5], [0, 5, 4],
        [2, 3, 7], [2, 7, 6],
        [0, 4, 7], [0, 7, 3],
        [1, 2, 6], [1, 6, 5],
    ], dtype=np.int32)
    if rot is not None:
        V = V @ rot.T
    V = V + np.asarray(center, dtype=np.float64)
    return V, F


def make_lofted_prism(sections_xyz, cap0=True, cap1=True):
    """
    Closed outward-oriented lofted prism from a sequence of CCW 2D/3D cross-section loops
    all having the same vertex count (each loop ordered CCW when viewed from +Z).
    """
    n_s = len(sections_xyz)
    n_p = len(sections_xyz[0])
    V = np.vstack([np.asarray(s, dtype=np.float64) for s in sections_xyz])
    F = []
    for k in range(n_s - 1):
        r0 = k * n_p
        r1 = (k + 1) * n_p
        for i in range(n_p):
            j = (i + 1) % n_p
            F.append([r0 + i, r0 + j, r1 + j])
            F.append([r0 + i, r1 + j, r1 + i])
    if cap0:
        c0 = len(V)
        V = np.vstack([V, np.mean(sections_xyz[0], axis=0, keepdims=True)])
        for i in range(n_p):
            j = (i + 1) % n_p
            F.append([c0, j, i])
    if cap1:
        c1 = len(V)
        V = np.vstack([V, np.mean(sections_xyz[-1], axis=0, keepdims=True)])
        top = (n_s - 1) * n_p
        for i in range(n_p):
            j = (i + 1) % n_p
            F.append([c1, top + i, top + j])
    return V, np.array(F, dtype=np.int32)


def make_cylinder(r0, r1, z0, z1, segs=32, z_segs=1, cap0=True, cap1=True, center=(0, 0, 0), rot=None):
    ang = np.linspace(0, 2 * math.pi, segs, endpoint=False)
    ca, sa = np.cos(ang), np.sin(ang)
    zs = np.linspace(z0, z1, z_segs + 1)
    rs = np.linspace(r0, r1, z_segs + 1)
    verts = []
    for k in range(z_segs + 1):
        for i in range(segs):
            verts.append([rs[k] * ca[i], rs[k] * sa[i], zs[k]])
    faces = []
    for k in range(z_segs):
        r_b = k * segs
        r_t = (k + 1) * segs
        for i in range(segs):
            j = (i + 1) % segs
            faces.append([r_b + i, r_b + j, r_t + j])
            faces.append([r_b + i, r_t + j, r_t + i])
    if cap0 and r0 > 1e-6:
        c0 = len(verts)
        verts.append([0.0, 0.0, z0])
        for i in range(segs):
            j = (i + 1) % segs
            faces.append([c0, j, i])
    if cap1 and r1 > 1e-6:
        c1 = len(verts)
        verts.append([0.0, 0.0, z1])
        top = z_segs * segs
        for i in range(segs):
            j = (i + 1) % segs
            faces.append([c1, top + i, top + j])
    V = np.array(verts, dtype=np.float64)
    F = np.array(faces, dtype=np.int32)
    if rot is not None:
        V = V @ rot.T
    V = V + np.asarray(center, dtype=np.float64)
    return V, F


def make_ring_tube(r_in, r_out, z0, z1, segs=48, z_segs=1, a0=0.0, a1=2 * math.pi):
    closed_loop = abs((a1 - a0) - 2 * math.pi) < 1e-6
    n_ang = segs if closed_loop else segs + 1
    ang = np.linspace(a0, a1, n_ang, endpoint=not closed_loop)
    ca, sa = np.cos(ang), np.sin(ang)
    zs = np.linspace(z0, z1, z_segs + 1)

    n_layer = z_segs + 1
    n_side = n_layer * n_ang
    V = np.zeros((2 * n_side, 3), dtype=np.float64)
    for k, zk in enumerate(zs):
        s0 = k * n_ang
        V[s0:s0 + n_ang, 0] = r_out * ca
        V[s0:s0 + n_ang, 1] = r_out * sa
        V[s0:s0 + n_ang, 2] = zk
        si = n_side + s0
        V[si:si + n_ang, 0] = r_in * ca
        V[si:si + n_ang, 1] = r_in * sa
        V[si:si + n_ang, 2] = zk

    def vo(k, i): return k * n_ang + i
    def vi(k, i): return n_side + k * n_ang + i

    F = []
    for k in range(z_segs):
        for i in range(segs):
            j = (i + 1) % n_ang
            F.append([vo(k, i), vo(k, j), vo(k + 1, j)])
            F.append([vo(k, i), vo(k + 1, j), vo(k + 1, i)])
            F.append([vi(k, i), vi(k + 1, j), vi(k, j)])
            F.append([vi(k, i), vi(k + 1, i), vi(k + 1, j)])
    for i in range(segs):
        j = (i + 1) % n_ang
        F.append([vo(z_segs, i), vo(z_segs, j), vi(z_segs, j)])
        F.append([vo(z_segs, i), vi(z_segs, j), vi(z_segs, i)])
        F.append([vi(0, i), vi(0, j), vo(0, j)])
        F.append([vi(0, i), vo(0, j), vo(0, i)])

    if not closed_loop:
        for k in range(z_segs):
            F.append([vo(k, 0), vo(k + 1, 0), vi(k + 1, 0)])
            F.append([vo(k, 0), vi(k + 1, 0), vi(k, 0)])
            e = n_ang - 1
            F.append([vo(k, e), vi(k + 1, e), vo(k + 1, e)])
            F.append([vo(k, e), vi(k, e), vi(k + 1, e)])

    return V, np.array(F, dtype=np.int32)


def make_revolve_shell(profile_rz, segs=48, thickness=0.0, cap_ends=True):
    pts = np.asarray(profile_rz, dtype=np.float64)
    n_p = len(pts)
    ang = np.linspace(0, 2 * math.pi, segs, endpoint=False)
    ca, sa = np.cos(ang), np.sin(ang)

    if thickness <= 0:
        V = np.zeros((n_p * segs, 3), dtype=np.float64)
        for k, (r, z) in enumerate(pts):
            V[k*segs:(k+1)*segs, 0] = r * ca
            V[k*segs:(k+1)*segs, 1] = r * sa
            V[k*segs:(k+1)*segs, 2] = z
        F = []
        for k in range(n_p - 1):
            for i in range(segs):
                j = (i + 1) % segs
                a = k * segs + i; b = k * segs + j
                c = (k + 1) * segs + j; d = (k + 1) * segs + i
                F.append([a, b, c]); F.append([a, c, d])
        return V, np.array(F, dtype=np.int32)

    tang = np.zeros_like(pts)
    tang[0] = pts[1] - pts[0]
    tang[-1] = pts[-1] - pts[-2]
    if n_p > 2:
        tang[1:-1] = pts[2:] - pts[:-2]
    nrm = np.column_stack([tang[:, 1], -tang[:, 0]])
    ln = np.linalg.norm(nrm, axis=1, keepdims=True)
    ln[ln < 1e-12] = 1.0
    nrm /= ln
    pts_in = pts - nrm * thickness
    pts_in[:, 0] = np.maximum(pts_in[:, 0], 0.005)

    V_out = np.zeros((n_p * segs, 3), dtype=np.float64)
    V_in = np.zeros((n_p * segs, 3), dtype=np.float64)
    for k in range(n_p):
        r, z = pts[k]
        V_out[k*segs:(k+1)*segs, 0] = r * ca
        V_out[k*segs:(k+1)*segs, 1] = r * sa
        V_out[k*segs:(k+1)*segs, 2] = z
        ri, zi = pts_in[k]
        V_in[k*segs:(k+1)*segs, 0] = ri * ca
        V_in[k*segs:(k+1)*segs, 1] = ri * sa
        V_in[k*segs:(k+1)*segs, 2] = zi

    off = n_p * segs
    V = np.vstack([V_out, V_in])
    F = []
    for k in range(n_p - 1):
        for i in range(segs):
            j = (i + 1) % segs
            a = k*segs + i; b = k*segs + j; c = (k+1)*segs + j; d = (k+1)*segs + i
            F.append([a, b, c]); F.append([a, c, d])
            ai = off + a; bi = off + b; ci = off + c; di = off + d
            F.append([ai, ci, bi]); F.append([ai, di, ci])
    if cap_ends:
        for i in range(segs):
            j = (i + 1) % segs
            F.append([i, off + i, off + j]); F.append([i, off + j, j])
            t = (n_p - 1) * segs
            F.append([t + i, t + j, off + t + j]); F.append([t + i, off + t + j, off + t + i])
    return V, np.array(F, dtype=np.int32)


def make_sphere(radius, center=(0, 0, 0), u_segs=20, v_segs=14, theta_max=math.pi):
    verts = [[0.0, 0.0, radius]]
    for iv in range(1, v_segs):
        theta = theta_max * iv / v_segs
        st, ct = math.sin(theta), math.cos(theta)
        for iu in range(u_segs):
            phi = 2 * math.pi * iu / u_segs
            verts.append([radius * st * math.cos(phi), radius * st * math.sin(phi), radius * ct])
    closed = abs(theta_max - math.pi) < 1e-6
    south_idx = len(verts)
    if closed:
        verts.append([0.0, 0.0, -radius])
    else:
        st, ct = math.sin(theta_max), math.cos(theta_max)
        for iu in range(u_segs):
            phi = 2 * math.pi * iu / u_segs
            verts.append([radius * st * math.cos(phi), radius * st * math.sin(phi), radius * ct])

    F = []
    for iu in range(u_segs):
        ju = (iu + 1) % u_segs
        F.append([0, 1 + iu, 1 + ju])
    n_rings = v_segs - 1 if closed else v_segs
    for iv in range(n_rings - 1):
        r0 = 1 + iv * u_segs
        r1 = 1 + (iv + 1) * u_segs
        for iu in range(u_segs):
            ju = (iu + 1) % u_segs
            F.append([r0 + iu, r1 + iu, r1 + ju])
            F.append([r0 + iu, r1 + ju, r0 + ju])
    if closed:
        r_last = 1 + (v_segs - 2) * u_segs
        for iu in range(u_segs):
            ju = (iu + 1) % u_segs
            F.append([r_last + iu, south_idx, r_last + ju])

    V = np.array(verts, dtype=np.float64) + np.asarray(center, dtype=np.float64)
    return V, np.array(F, dtype=np.int32)


def make_tube(points, radius, segs=10, cap=True):
    pts = np.asarray(points, dtype=np.float64)
    n = len(pts)
    if n < 2:
        return np.zeros((0, 3)), np.zeros((0, 3), dtype=np.int32)
    ang = np.linspace(0, 2 * math.pi, segs, endpoint=False)
    ca, sa = np.cos(ang), np.sin(ang)

    u, v, w = _frame_from_dir(pts[1] - pts[0])
    rings = []
    for k in range(n):
        t = (pts[1] - pts[0]) if k == 0 else ((pts[-1] - pts[-2]) if k == n - 1 else (pts[k + 1] - pts[k - 1]))
        t = t / (np.linalg.norm(t) + 1e-12)
        u = u - np.dot(u, t) * t
        un = np.linalg.norm(u)
        if un < 1e-6:
            u, v, _ = _frame_from_dir(t)
        else:
            u /= un
            v = np.cross(t, u)
        ring = pts[k] + radius * (ca[:, None] * u[None, :] + sa[:, None] * v[None, :])
        rings.append(ring)

    V = np.vstack(rings)
    F = []
    for k in range(n - 1):
        for i in range(segs):
            j = (i + 1) % segs
            a = k * segs + i; b = k * segs + j
            c = (k + 1) * segs + j; d = (k + 1) * segs + i
            F.append([a, b, c]); F.append([a, c, d])
    if cap:
        c0 = len(V); V = np.vstack([V, pts[0:1]])
        c1 = len(V); V = np.vstack([V, pts[-1:]])
        for i in range(segs):
            j = (i + 1) % segs
            F.append([c0, j, i])
            off = (n - 1) * segs
            F.append([c1, off + i, off + j])
    return V, np.array(F, dtype=np.int32)


def make_grid_shell(P_outer, thickness, normal_dir=None):
    nu, nv, _ = P_outer.shape
    du = np.zeros_like(P_outer)
    dv = np.zeros_like(P_outer)
    du[1:-1] = P_outer[2:] - P_outer[:-2]
    du[0] = P_outer[1] - P_outer[0]
    du[-1] = P_outer[-1] - P_outer[-2]
    dv[:, 1:-1] = P_outer[:, 2:] - P_outer[:, :-2]
    dv[:, 0] = P_outer[:, 1] - P_outer[:, 0]
    dv[:, -1] = P_outer[:, -1] - P_outer[:, -2]
    nrm = np.cross(du, dv)
    ln = np.linalg.norm(nrm, axis=2, keepdims=True)
    ln[ln < 1e-12] = 1.0
    nrm /= ln
    if normal_dir is not None:
        if np.sum(nrm * normal_dir) < 0:
            P_outer = P_outer[:, ::-1, :].copy()
            nrm = -nrm[:, ::-1, :]

    P_inner = P_outer - nrm * thickness
    n_pts = nu * nv
    V = np.vstack([P_outer.reshape(-1, 3), P_inner.reshape(-1, 3)])

    def idx_o(i, j): return i * nv + j
    def idx_i(i, j): return n_pts + i * nv + j

    F = []
    for i in range(nu - 1):
        for j in range(nv - 1):
            a, b, c, d = idx_o(i, j), idx_o(i + 1, j), idx_o(i + 1, j + 1), idx_o(i, j + 1)
            F.append([a, b, c]); F.append([a, c, d])
            ai, bi, ci, di = idx_i(i, j), idx_i(i + 1, j), idx_i(i + 1, j + 1), idx_i(i, j + 1)
            F.append([ai, ci, bi]); F.append([ai, di, ci])
    for i in range(nu - 1):
        F.append([idx_o(i, 0), idx_i(i, 0), idx_i(i + 1, 0)])
        F.append([idx_o(i, 0), idx_i(i + 1, 0), idx_o(i + 1, 0)])
        j = nv - 1
        F.append([idx_o(i, j), idx_o(i + 1, j), idx_i(i + 1, j)])
        F.append([idx_o(i, j), idx_i(i + 1, j), idx_i(i, j)])
    for j in range(nv - 1):
        F.append([idx_o(0, j), idx_o(0, j + 1), idx_i(0, j + 1)])
        F.append([idx_o(0, j), idx_i(0, j + 1), idx_i(0, j)])
        i = nu - 1
        F.append([idx_o(i, j), idx_i(i, j), idx_i(i, j + 1)])
        F.append([idx_o(i, j), idx_i(i, j + 1), idx_o(i, j + 1)])
    return V, np.array(F, dtype=np.int32)


def make_jagged_panel(r_in, r_out, z0, z1, a_start_fn, a_end_fn, nz, na, peel_fn=None):
    zs = np.linspace(z0, z1, nz + 1)
    n_grid = (nz + 1) * (na + 1)
    V = np.zeros((2 * n_grid, 3), dtype=np.float64)

    for iz, z in enumerate(zs):
        a0 = float(a_start_fn(z))
        a1 = float(a_end_fn(z))
        if a1 <= a0 + 1e-4:
            a1 = a0 + 1e-4
        angs = np.linspace(a0, a1, na + 1)
        for ia, a in enumerate(angs):
            dr = peel_fn(z, a) if peel_fn is not None else 0.0
            idx = iz * (na + 1) + ia
            ca, sa = math.cos(a), math.sin(a)
            V[idx] = [(r_out + dr) * ca, (r_out + dr) * sa, z]
            V[n_grid + idx] = [(r_in + dr) * ca, (r_in + dr) * sa, z]

    def vo(iz, ia): return iz * (na + 1) + ia
    def vi(iz, ia): return n_grid + iz * (na + 1) + ia

    F = []
    for iz in range(nz):
        for ia in range(na):
            F.append([vo(iz, ia), vo(iz, ia + 1), vo(iz + 1, ia + 1)])
            F.append([vo(iz, ia), vo(iz + 1, ia + 1), vo(iz + 1, ia)])
            F.append([vi(iz, ia), vi(iz + 1, ia + 1), vi(iz, ia + 1)])
            F.append([vi(iz, ia), vi(iz + 1, ia), vi(iz + 1, ia + 1)])
    for ia in range(na):
        F.append([vi(0, ia), vi(0, ia + 1), vo(0, ia + 1)])
        F.append([vi(0, ia), vo(0, ia + 1), vo(0, ia)])
        F.append([vo(nz, ia), vo(nz, ia + 1), vi(nz, ia + 1)])
        F.append([vo(nz, ia), vi(nz, ia + 1), vi(nz, ia)])
    for iz in range(nz):
        F.append([vo(iz, 0), vo(iz + 1, 0), vi(iz + 1, 0)])
        F.append([vo(iz, 0), vi(iz + 1, 0), vi(iz, 0)])
        F.append([vo(iz, na), vi(iz + 1, na), vo(iz + 1, na)])
        F.append([vo(iz, na), vi(iz, na), vi(iz + 1, na)])

    return V, np.array(F, dtype=np.int32)


def make_jagged_collar(r_in, r_out, a0, a1, z_bot_fn, z_top_fn, nz, na, peel_fn=None):
    angs = np.linspace(a0, a1, na + 1)
    n_grid = (nz + 1) * (na + 1)
    V = np.zeros((2 * n_grid, 3), dtype=np.float64)
    for ia, a in enumerate(angs):
        zb = float(z_bot_fn(a))
        zt = float(z_top_fn(a))
        if zt <= zb + 1e-4:
            zt = zb + 1e-4
        zs = np.linspace(zb, zt, nz + 1)
        ca, sa = math.cos(a), math.sin(a)
        for iz, z in enumerate(zs):
            dr = peel_fn(z, a) if peel_fn is not None else 0.0
            idx = iz * (na + 1) + ia
            V[idx] = [(r_out + dr) * ca, (r_out + dr) * sa, z]
            V[n_grid + idx] = [(r_in + dr) * ca, (r_in + dr) * sa, z]

    def vo(iz, ia): return iz * (na + 1) + ia
    def vi(iz, ia): return n_grid + iz * (na + 1) + ia

    F = []
    for iz in range(nz):
        for ia in range(na):
            F.append([vo(iz, ia), vo(iz, ia + 1), vo(iz + 1, ia + 1)])
            F.append([vo(iz, ia), vo(iz + 1, ia + 1), vo(iz + 1, ia)])
            F.append([vi(iz, ia), vi(iz + 1, ia + 1), vi(iz, ia + 1)])
            F.append([vi(iz, ia), vi(iz + 1, ia), vi(iz + 1, ia + 1)])
    for ia in range(na):
        F.append([vi(0, ia), vi(0, ia + 1), vo(0, ia + 1)])
        F.append([vi(0, ia), vo(0, ia + 1), vo(0, ia)])
        F.append([vo(nz, ia), vo(nz, ia + 1), vi(nz, ia + 1)])
        F.append([vo(nz, ia), vi(nz, ia + 1), vi(nz, ia)])
    for iz in range(nz):
        F.append([vo(iz, 0), vo(iz + 1, 0), vi(iz + 1, 0)])
        F.append([vo(iz, 0), vi(iz + 1, 0), vi(iz, 0)])
        F.append([vo(iz, na), vi(iz + 1, na), vo(iz + 1, na)])
        F.append([vo(iz, na), vi(iz, na), vi(iz + 1, na)])
    return V, np.array(F, dtype=np.int32)


def make_irregular_foil(center, rot, radius, rng, n_rad=7):
    angs = np.linspace(0, 2 * math.pi, n_rad, endpoint=False) + rng.uniform(-0.18, 0.18, n_rad)
    radii = radius * rng.uniform(0.50, 1.28, n_rad)
    thick = 0.011
    pts_o = [np.array([rng.uniform(-0.04, 0.04), 0.0, 0.0])]
    for i in range(n_rad):
        r1 = radii[i] * 0.48
        r2 = radii[i]
        c, s = math.cos(angs[i]), math.sin(angs[i])
        pts_o.append(np.array([rng.uniform(-0.045, 0.045), r1 * c, r1 * s]))
        pts_o.append(np.array([rng.uniform(-0.078, 0.078), r2 * c, r2 * s]))
    pts_o = np.array(pts_o)
    pts_i = pts_o.copy()
    pts_i[:, 0] -= thick

    Vo = pts_o @ rot.T + center
    Vi = pts_i @ rot.T + center
    n_p = len(Vo)
    V = np.vstack([Vo, Vi])

    F = []
    for i in range(n_rad):
        j = (i + 1) % n_rad
        m0, o0 = 1 + 2 * i, 2 + 2 * i
        m1, o1 = 1 + 2 * j, 2 + 2 * j
        F.append([0, m0, m1])
        F.append([m0, o0, o1]); F.append([m0, o1, m1])
        F.append([n_p, n_p + m1, n_p + m0])
        F.append([n_p + m0, n_p + o1, n_p + o0]); F.append([n_p + m0, n_p + m1, n_p + o1])
        F.append([o0, n_p + o0, n_p + o1]); F.append([o0, n_p + o1, o1])
    return V, np.array(F, dtype=np.int32)


# =============================================================================
# DETERMINISTIC TEAR PROFILE FOR SECTOR 4 BREACH (CALIBRATED TO AS13-59-8500)
# =============================================================================
def breach_edges_rad(z_val):
    z_norm = np.clip((z_val - PARAMS["breach_z_min"]) /
                     (PARAMS["breach_z_max"] - PARAMS["breach_z_min"]), 0.0, 1.0)
    ctrl_z = np.array([0.00, 0.12, 0.25, 0.42, 0.58, 0.74, 0.88, 1.00])
    ctrl_l = np.array([-25.0, -31.5, -30.5, -29.2, -31.0, -29.8, -28.5, -23.0])
    ctrl_r = np.array([ 22.0,  34.5,  31.2,  35.2,  27.4,  31.5,  23.5,  17.0])

    az_l = np.interp(z_norm, ctrl_z, ctrl_l) - 1.8 * np.sin(21.0 * z_norm + 0.5) - 1.0 * np.cos(47.0 * z_norm + 1.2)
    az_r = np.interp(z_norm, ctrl_z, ctrl_r) + 2.6 * np.sin(18.0 * z_norm + 1.5) + 1.4 * np.cos(41.0 * z_norm + 0.4)
    return np.radians(az_l), np.radians(az_r)


def breach_z_bot(az_rad):
    u = az_rad / math.radians(32.0)
    return PARAMS["breach_z_min"] + 0.085 * math.sin(6.5 * u + 0.4) + 0.045 * math.cos(14.0 * u)


def breach_z_top(az_rad):
    u = az_rad / math.radians(32.0)
    return PARAMS["breach_z_max"] + 0.075 * math.cos(5.5 * u - 0.6) - 0.055 * math.sin(13.0 * u + 0.8)


def tear_peel_offset(z, az_rad):
    if z < PARAMS["breach_z_min"] - 0.12 or z > PARAMS["breach_z_max"] + 0.12:
        return 0.0
    az_l, az_r = breach_edges_rad(z)
    d_l = float(az_l) - az_rad
    d_r = az_rad - float(az_r)
    if 0.0 <= d_l < math.radians(7.0):
        s = 1.0 - d_l / math.radians(7.0)
        return 0.048 * (s ** 2) * (0.65 + 0.35 * math.sin(8.5 * z))
    if 0.0 <= d_r < math.radians(9.0):
        s = 1.0 - d_r / math.radians(9.0)
        return 0.088 * (s ** 2) * (0.60 + 0.40 * math.cos(7.2 * z + 0.5))
    return 0.0


# =============================================================================
# MODULE 1: MAIN HULL, RADIATORS, FORWARD RING, UMBILICAL & AFT HEAT SHIELD
# =============================================================================
def build_hull(mc: MeshCollector, damaged: bool, hi_res: bool):
    R = PARAMS["hull_radius"]
    t = PARAMS["hull_wall_thick"]
    z0 = PARAMS["hull_z_aft"]
    z1 = PARAMS["hull_z_fwd"]
    segs_full = 128 if hi_res else 72
    segs_arc = 22 if hi_res else 12

    # --- 1A. Outer Honeycomb Skin Panels (well-conditioned aspect ratio, zero depth bleed) ---
    seam_gap = math.radians(0.32)
    intact_splits = [(z0, 1.50, 9 if hi_res else 6),
                     (1.52, 3.82, 16 if hi_res else 10),
                     (3.84, z1, 5 if hi_res else 3)]

    if damaged:
        for sc_deg in [120, 180, -120]:
            a0 = math.radians(sc_deg - 30.0) + seam_gap
            a1 = math.radians(sc_deg + 30.0) - seam_gap
            for za, zb, zs in intact_splits:
                V, F = make_ring_tube(R - t, R, za, zb, segs=segs_arc, z_segs=zs, a0=a0, a1=a1)
                mc.add("Aluminium_satin", V, F)

        nz_tear = 56 if hi_res else 36
        na_side = 18 if hi_res else 11
        V, F = make_jagged_panel(
            R - t, R, PARAMS["breach_z_min"], PARAMS["breach_z_max"],
            a_start_fn=lambda z: math.radians(-90.0) + seam_gap,
            a_end_fn=lambda z: float(breach_edges_rad(z)[0]),
            nz=nz_tear, na=na_side, peel_fn=tear_peel_offset,
        )
        mc.add("Aluminium_satin", V, F)

        V, F = make_jagged_panel(
            R - t, R, PARAMS["breach_z_min"], PARAMS["breach_z_max"],
            a_start_fn=lambda z: float(breach_edges_rad(z)[1]),
            a_end_fn=lambda z: math.radians(90.0) - seam_gap,
            nz=nz_tear, na=na_side, peel_fn=tear_peel_offset,
        )
        mc.add("Aluminium_satin", V, F)

        na_col = 56 if hi_res else 34
        V, F = make_jagged_collar(
            R - t, R, math.radians(-90.0) + seam_gap, math.radians(90.0) - seam_gap,
            z_bot_fn=lambda a: breach_z_top(a) if abs(a) < math.radians(31.0) else PARAMS["breach_z_max"],
            z_top_fn=lambda a: z1,
            nz=4 if hi_res else 3, na=na_col, peel_fn=tear_peel_offset,
        )
        mc.add("Aluminium_satin", V, F)

        V, F = make_jagged_collar(
            R - t, R, math.radians(-90.0) + seam_gap, math.radians(90.0) - seam_gap,
            z_bot_fn=lambda a: z0,
            z_top_fn=lambda a: breach_z_bot(a) if abs(a) < math.radians(31.0) else PARAMS["breach_z_min"],
            nz=3 if hi_res else 2, na=na_col, peel_fn=tear_peel_offset,
        )
        mc.add("Aluminium_satin", V, F)
    else:
        for sc_deg in [0, 60, 120, 180, -120, -60]:
            a0 = math.radians(sc_deg - 30.0) + seam_gap
            a1 = math.radians(sc_deg + 30.0) - seam_gap
            for za, zb, zs in intact_splits:
                V, F = make_ring_tube(R - t, R, za, zb, segs=segs_arc, z_segs=zs, a0=a0, a1=a1)
                mc.add("Aluminium_satin", V, F)

    # Axial stiffener ribs along intact sector seams (strictly proud of hull, subdivided)
    for sc_deg in [0, 60, 120, 180, -120, -60]:
        rib_a = math.radians(sc_deg - 30.0)
        if damaged and abs(math.degrees(rib_a)) < 34.0:
            continue
        rot = _rot_z(rib_a)
        z_ribs = np.linspace(z0 + 0.06, z1 - 0.06, 11)
        for k in range(10):
            pos = np.array([(R + 0.012) * math.cos(rib_a), (R + 0.012) * math.sin(rib_a),
                            0.5 * (z_ribs[k] + z_ribs[k + 1])])
            V, F = make_box((0.016, 0.022, (z_ribs[k + 1] - z_ribs[k]) - 0.004), center=pos, rot=rot)
            mc.add("Exposed_structure", V, F)

    # --- 1B. Circumferential Structural Rings ---
    for zr, dr, h in [(z0 + 0.04, 0.024, 0.09), (1.51, 0.016, 0.036), (3.83, 0.016, 0.036), (z1 - 0.03, 0.024, 0.10)]:
        if damaged and 0.20 < zr < 4.20:
            az_l, az_r = breach_edges_rad(zr)
            V, F = make_ring_tube(R + 0.002, R + dr, zr - h/2, zr + h/2, segs=segs_full,
                                  a0=float(az_r) + 0.01, a1=2 * math.pi + float(az_l) - 0.01)
        else:
            V, F = make_ring_tube(R + 0.002, R + dr, zr - h/2, zr + h/2, segs=segs_full)
        mc.add("Exposed_structure", V, F)

    # --- 1C. White Coated Radiator Panels (strictly proud of hull, high axial subdivision) ---
    r_rad_in = PARAMS["radiator_r_in"]
    r_rad_out = PARAMS["radiator_r_out"]

    n_eps = 8
    eps_seg = 14 if hi_res else 9
    for k in range(n_eps):
        a0_deg = -180.0 + k * (360.0 / n_eps) + 3.0
        a1_deg = -180.0 + (k + 1) * (360.0 / n_eps) - 3.0
        a0r, a1r = math.radians(a0_deg), math.radians(a1_deg)
        if damaged and a0_deg < 32.0 and a1_deg > -32.0:
            if a1_deg <= 32.0 and a0_deg >= -32.0:
                continue
            if a0_deg < -30.0:
                V, F = make_jagged_panel(
                    r_rad_in, r_rad_out, PARAMS["eps_z0"], PARAMS["eps_z1"],
                    a_start_fn=lambda z, a0r=a0r: a0r,
                    a_end_fn=lambda z, a1r=a1r: min(a1r, float(breach_edges_rad(z)[0])),
                    nz=8 if hi_res else 5, na=eps_seg, peel_fn=tear_peel_offset,
                )
                mc.add("White_painted_radiator", V, F)
            if a1_deg > 30.0:
                V, F = make_jagged_panel(
                    r_rad_in, r_rad_out, PARAMS["eps_z0"], PARAMS["eps_z1"],
                    a_start_fn=lambda z, a0r=a0r: max(a0r, float(breach_edges_rad(z)[1])),
                    a_end_fn=lambda z, a1r=a1r: a1r,
                    nz=8 if hi_res else 5, na=eps_seg, peel_fn=tear_peel_offset,
                )
                mc.add("White_painted_radiator", V, F)
        else:
            V, F = make_ring_tube(r_rad_in, r_rad_out, PARAMS["eps_z0"], PARAMS["eps_z1"],
                                  segs=eps_seg, z_segs=4 if hi_res else 3, a0=a0r, a1=a1r)
            mc.add("White_painted_radiator", V, F)

    ecs_seg = 48 if hi_res else 28
    ecs_nz = 14 if hi_res else 9
    for side_idx, (a0_deg, a1_deg) in enumerate([(-162.0, -2.0), (2.0, 162.0)]):
        a0r, a1r = math.radians(a0_deg), math.radians(a1_deg)
        if damaged:
            if side_idx == 0:
                V, F = make_jagged_panel(
                    r_rad_in, r_rad_out, PARAMS["ecs_z0"], PARAMS["ecs_z1"],
                    a_start_fn=lambda z, a0r=a0r: a0r,
                    a_end_fn=lambda z: float(breach_edges_rad(z)[0]),
                    nz=ecs_nz, na=ecs_seg, peel_fn=tear_peel_offset,
                )
            else:
                V, F = make_jagged_panel(
                    r_rad_in, r_rad_out, PARAMS["ecs_z0"], PARAMS["ecs_z1"],
                    a_start_fn=lambda z: float(breach_edges_rad(z)[1]),
                    a_end_fn=lambda z, a1r=a1r: a1r,
                    nz=ecs_nz, na=ecs_seg, peel_fn=tear_peel_offset,
                )
            mc.add("White_painted_radiator", V, F)
        else:
            V, F = make_ring_tube(r_rad_in, r_rad_out, PARAMS["ecs_z0"], PARAMS["ecs_z1"],
                                  segs=ecs_seg, z_segs=ecs_nz, a0=a0r, a1=a1r)
            mc.add("White_painted_radiator", V, F)

        n_ribs = 8 if hi_res else 5
        for ir in range(n_ribs):
            zr = PARAMS["ecs_z0"] + (ir + 0.5) * (PARAMS["ecs_z1"] - PARAMS["ecs_z0"]) / n_ribs
            aa0, aa1 = a0r, a1r
            if damaged:
                az_l, az_r = breach_edges_rad(zr)
                if side_idx == 0:
                    aa1 = min(aa1, float(az_l))
                else:
                    aa0 = max(aa0, float(az_r))
            if aa1 > aa0 + 0.05:
                V, F = make_ring_tube(r_rad_out + 0.002, r_rad_out + 0.010,
                                      zr - 0.011, zr + 0.011, segs=ecs_seg, a0=aa0, a1=aa1)
                mc.add("White_painted_radiator", V, F)

    # --- 1D. External Access Hatches & Clamps ---
    for az_d, zh, hw, hh in [(-95.0, 2.55, 0.42, 0.58), (95.0, 2.40, 0.40, 0.52),
                             (150.0, 2.75, 0.48, 0.62), (-150.0, 2.65, 0.45, 0.55),
                             (-62.0, 2.15, 0.32, 0.42), (62.0, 2.20, 0.32, 0.42)]:
        a = math.radians(az_d)
        rot = _rot_z(a)
        pos = np.array([(R + 0.016) * math.cos(a), (R + 0.016) * math.sin(a), zh])
        V, F = make_box((0.020, hw, hh), center=pos, rot=rot)
        mc.add("Aluminium_satin", V, F)

    for cl_deg in [-90.0, 90.0, 180.0]:
        a = math.radians(cl_deg)
        rot = _rot_z(a)
        pos = np.array([(R + 0.058) * math.cos(a), (R + 0.058) * math.sin(a), 2.15])
        V, F = make_box((0.10, 0.13, 0.46), center=pos, rot=rot)
        mc.add("Exposed_structure", V, F)

    # --- 1E. Forward CM-SM Interface Ring, 3 Compression Pads & Swept Chamfered Umbilical Fairing ---
    V, F = make_ring_tube(PARAMS["tunnel_radius"], R - 0.02, z1 - 0.06, z1 + 0.02, segs=segs_full)
    mc.add("Exposed_structure", V, F)
    V, F = make_ring_tube(R - 0.16, R - 0.02, z1 + 0.02, z1 + 0.08, segs=segs_full)
    mc.add("Aluminium_satin", V, F)

    for pad_deg in [20.0, 140.0, -100.0]:
        a = math.radians(pad_deg)
        rot = _rot_z(a)
        pos = np.array([(R - 0.09) * math.cos(a), (R - 0.09) * math.sin(a),
                        0.5 * (z1 + 0.02 + PARAMS["fwd_ring_z_top"])])
        V, F = make_box((0.16, 0.24, PARAMS["fwd_ring_z_top"] - (z1 + 0.02)), center=pos, rot=rot)
        mc.add("Exposed_structure", V, F)

    # Multi-station swept beveled CM-SM Umbilical Fairing (matches iconic silhouette in AS13-59-8500!)
    ua = math.radians(PARAMS["umbilical_az_deg"])
    urot = _rot_z(ua)
    uw = PARAMS["umbilical_width"]
    ud = PARAMS["umbilical_depth"]
    uz0, uz1 = PARAMS["umbilical_z0"], PARAMS["umbilical_z1"]
    # 5 axial stations: sloped aft ramp -> full main body -> slight forward taper -> chamfered tip
    stations_spec = [
        # (z, r_inner, r_outer, half_width, chamfer)
        (uz0,        R - 0.02, R + 0.04,       uw * 0.42, 0.03),
        (uz0 + 0.18, R - 0.02, R + ud,         uw * 0.50, 0.045),
        (z1 + 0.04,  R - 0.04, R + ud,         uw * 0.50, 0.045),
        (uz1 - 0.05, R - 0.10, R + ud * 0.78,  uw * 0.44, 0.040),
        (uz1 + 0.02, R - 0.14, R + ud * 0.55,  uw * 0.38, 0.035),
    ]
    sec_loops = []
    for zs, ri, ro, hw, ch in stations_spec:
        # 6-point chamfered rectangle in local (x=radial, y=tangent), CCW viewed from +Z
        loop_loc = np.array([
            [ri,      -hw,      zs],
            [ro - ch, -hw,      zs],
            [ro,      -hw + ch, zs],
            [ro,       hw - ch, zs],
            [ro - ch,  hw,      zs],
            [ri,       hw,      zs],
        ], dtype=np.float64)
        sec_loops.append(loop_loc @ urot.T)
    V, F = make_lofted_prism(sec_loops, cap0=True, cap1=True)
    mc.add("Aluminium_satin", V, F)

    # --- 1F. Internal Central Tunnel & 6 Subdivided Radial Sector Bulkheads ---
    V, F = make_cylinder(PARAMS["tunnel_radius"], PARAMS["tunnel_radius"], z0 + 0.05, z1 - 0.04,
                         segs=48 if hi_res else 24, z_segs=10 if hi_res else 6, cap0=True, cap1=True)
    mc.add("Exposed_structure", V, F)

    bh_r_in = PARAMS["tunnel_radius"] + 0.01
    bh_r_out = R - 0.11
    z_bays = np.linspace(z0 + 0.08, z1 - 0.08, 9)
    r_bays = np.linspace(bh_r_in, bh_r_out, 3)
    for bh_deg in [-30.0, 30.0, 90.0, 150.0, -150.0, -90.0]:
        a = math.radians(bh_deg)
        rot = _rot_z(a)
        for kz in range(8):
            zc = 0.5 * (z_bays[kz] + z_bays[kz + 1])
            dz = z_bays[kz + 1] - z_bays[kz] - 0.004
            for kr in range(2):
                rc = 0.5 * (r_bays[kr] + r_bays[kr + 1])
                dr = r_bays[kr + 1] - r_bays[kr] - 0.004
                pos = np.array([rc * math.cos(a), rc * math.sin(a), zc])
                V, F = make_box((dr, 0.030, dz), center=pos, rot=rot)
                mc.add("Exposed_structure", V, F)
        # Cleanly offset horizontal & vertical stiffener ribs on the two exposed Sector 4 walls
        if damaged and bh_deg in (-30.0, 30.0):
            inward_sign = 1.0 if bh_deg < 0 else -1.0
            for kz in range(1, 8):
                pos = rot @ np.array([0.5 * (bh_r_in + bh_r_out), inward_sign * 0.032, z_bays[kz]])
                V, F = make_box((bh_r_out - bh_r_in - 0.06, 0.026, 0.030), center=pos, rot=rot)
                mc.add("Exposed_structure", V, F)
            for rr_v in [bh_r_in + 0.42, bh_r_in + 0.86]:
                for kz in range(8):
                    zc = 0.5 * (z_bays[kz] + z_bays[kz + 1])
                    pos = rot @ np.array([rr_v, inward_sign * 0.032, zc])
                    V, F = make_box((0.026, 0.024, (z_bays[kz + 1] - z_bays[kz]) - 0.04), center=pos, rot=rot)
                    mc.add("Exposed_structure", V, F)

    # --- 1G. Aft Domed Heat Shield (Fuller convex shoulder + flush radial/concentric ribs) ---
    n_prof = 22 if hi_res else 13
    s_vals = np.linspace(0.0, 1.0, n_prof)
    r_prof = PARAMS["aft_dome_r_inner"] + (PARAMS["aft_dome_r_outer"] - PARAMS["aft_dome_r_inner"]) * s_vals
    z_prof = PARAMS["aft_dome_z_inner"] + (PARAMS["aft_dome_z_outer"] - PARAMS["aft_dome_z_inner"]) * (1.0 - (1.0 - s_vals) ** 2.15)
    profile = list(zip(r_prof, z_prof)) + [(PARAMS["aft_dome_r_outer"], 0.03)]
    V, F = make_revolve_shell(profile, segs=segs_full, thickness=0.045, cap_ends=True)
    mc.add("Aluminium_satin", V, F)

    def dome_z(r):
        s = np.clip((r - PARAMS["aft_dome_r_inner"]) / (PARAMS["aft_dome_r_outer"] - PARAMS["aft_dome_r_inner"]), 0.0, 1.0)
        return PARAMS["aft_dome_z_inner"] + (PARAMS["aft_dome_z_outer"] - PARAMS["aft_dome_z_inner"]) * (1.0 - (1.0 - s) ** 2.15)

    for s_ring in [0.22, 0.42, 0.62, 0.80]:
        rr = PARAMS["aft_dome_r_inner"] + (PARAMS["aft_dome_r_outer"] - PARAMS["aft_dome_r_inner"]) * s_ring
        zr = dome_z(rr)
        V, F = make_ring_tube(rr - 0.014, rr + 0.014, zr - 0.022, zr + 0.002, segs=segs_full)
        mc.add("Exposed_structure", V, F)

    n_rad_ribs = 32 if hi_res else 24
    r_rib_pts = np.linspace(PARAMS["aft_dome_r_inner"] * 1.06, PARAMS["aft_dome_r_outer"] * 0.96, 8 if hi_res else 6)
    for ir in range(n_rad_ribs):
        a = 2.0 * math.pi * ir / n_rad_ribs
        pts = [[rr * math.cos(a), rr * math.sin(a), dome_z(rr) - 0.012] for rr in r_rib_pts]
        V, F = make_tube(pts, radius=0.013, segs=8 if hi_res else 6, cap=True)
        mc.add("Exposed_structure", V, F)

    for bl_deg in [-105.0, 105.0]:
        a = math.radians(bl_deg)
        rot = _rot_z(a)
        pos = np.array([1.56 * math.cos(a), 1.56 * math.sin(a), -0.17])
        V, F = make_box((0.44, 0.34, 0.22), center=pos, rot=rot)
        mc.add("Polyimide_gold", V, F)
        p_port = np.array([1.82 * math.cos(a), 1.82 * math.sin(a), -0.17])
        rot_port = rot @ np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0]], dtype=np.float64)
        V, F = make_cylinder(0.082, 0.072, -0.06, 0.08, segs=24 if hi_res else 16, center=p_port, rot=rot_port)
        mc.add("Exposed_structure", V, F)

    V, F = make_ring_tube(0.50, 0.72, PARAMS["aft_dome_z_inner"] - 0.06, PARAMS["aft_dome_z_inner"] + 0.08,
                          segs=64 if hi_res else 32)
    mc.add("Polyimide_gold", V, F)


# =============================================================================
# MODULE 2: SPS MAIN ENGINE (CLEAN SMOOTH BELL NOZZLE + INSET CARBON LINER)
# =============================================================================
def build_engine(mc: MeshCollector, hi_res: bool):
    segs = 112 if hi_res else 56
    n_bell = 36 if hi_res else 22

    z_mount = PARAMS["sps_z_mount"]
    z_throat = PARAMS["sps_z_throat"]
    r_throat = PARAMS["sps_r_throat"]
    z_exit = PARAMS["sps_z_exit"]
    r_exit = PARAMS["sps_r_exit"]
    wall = PARAMS["sps_wall_thick"]

    V, F = make_cylinder(r_throat * 1.15, r_throat * 1.45, z_throat, z_mount, segs=segs)
    mc.add("Exposed_structure", V, F)

    V, F = make_cylinder(r_throat * 1.05, r_throat * 1.22, z_throat - 0.08, z_throat + 0.08, segs=segs)
    mc.add("Engine_graphite", V, F)

    t_vals = np.linspace(0.0, 1.0, n_bell)
    z_bell = z_exit + (z_throat - z_exit) * t_vals
    r_bell = r_throat + (r_exit - r_throat) * (1.0 - t_vals ** 1.42)
    profile = list(zip(r_bell, z_bell))

    V, F = make_revolve_shell(profile, segs=segs, thickness=wall, cap_ends=True)
    mc.add("Engine_graphite", V, F)

    # Cleanly inset inner carbon liner (0.018 m inside inner wall) so zero grazing-angle slivers bleed out
    inner_profile = [(max(0.05, r - wall - 0.018), z) for (r, z) in profile[2:]]
    V_in, F_in = make_revolve_shell(inner_profile, segs=segs, thickness=0.0, cap_ends=False)
    F_in = F_in[:, [0, 2, 1]]
    mc.add("Nozzle_inner_carbon", V_in, F_in)

    for rt in [0.006, 0.24, 0.50, 0.72, 0.88]:
        rz = z_exit + (z_throat - z_exit) * rt
        rr = r_throat + (r_exit - r_throat) * (1.0 - rt ** 1.42)
        dr = 0.026 if rt < 0.05 else 0.016
        rh = 0.042 if rt < 0.05 else 0.026
        V, F = make_ring_tube(rr + 0.001, rr + dr, rz - rh * 0.5, rz + rh * 0.5, segs=segs)
        mc.add("Engine_graphite", V, F)

    for act_deg in [35.0, 145.0, -145.0, -35.0]:
        a = math.radians(act_deg)
        p0 = np.array([0.78 * math.cos(a), 0.78 * math.sin(a), PARAMS["aft_dome_z_inner"] + 0.02])
        p1 = np.array([0.38 * math.cos(a), 0.38 * math.sin(a), z_throat - 0.05])
        V, F = make_tube([p0, p1], radius=0.032, segs=12 if hi_res else 8, cap=True)
        mc.add("Exposed_structure", V, F)


# =============================================================================
# MODULE 3: RCS QUAD THRUSTER PODS (4 GROUPS x 4 NOZZLES, BEVELED HOUSINGS)
# =============================================================================
def build_rcs(mc: MeshCollector, hi_res: bool):
    R = PARAMS["hull_radius"]
    z_rcs = PARAMS["rcs_z"]
    pw, ph, pd = PARAMS["rcs_pod_w"], PARAMS["rcs_pod_h"], PARAMS["rcs_pod_d"]
    noz_segs = 24 if hi_res else 12

    for az_deg in PARAMS["rcs_az_degs"]:
        a = math.radians(az_deg)
        rot_az = _rot_z(a)

        # Chamfered/beveled aerodynamic pod housing (lofted 4 stations)
        hw, hh = pw * 0.5, ph * 0.5
        pod_stations = [
            (z_rcs - hh - 0.09, R - 0.01, R + pd * 0.45, hw * 0.72, 0.03),
            (z_rcs - hh,        R - 0.01, R + pd,        hw,        0.045),
            (z_rcs + hh,        R - 0.01, R + pd,        hw,        0.045),
            (z_rcs + hh + 0.09, R - 0.01, R + pd * 0.45, hw * 0.72, 0.03),
        ]
        loops = []
        for zs, ri, ro, w2, ch in pod_stations:
            loc = np.array([
                [ri,      -w2,      zs],
                [ro - ch, -w2,      zs],
                [ro,      -w2 + ch, zs],
                [ro,       w2 - ch, zs],
                [ro - ch,  w2,      zs],
                [ri,       w2,      zs],
            ], dtype=np.float64)
            loops.append(loc @ rot_az.T)
        V, F = make_lofted_prism(loops, cap0=True, cap1=True)
        mc.add("Aluminium_satin", V, F)

        nozzle_specs = [
            (np.array([R + pd * 0.90, 0.0, z_rcs + 0.13]), np.array([0.12, 0.0, 1.0])),
            (np.array([R + pd * 0.90, 0.0, z_rcs - 0.13]), np.array([0.12, 0.0, -1.0])),
            (np.array([R + pd * 0.90,  0.10, z_rcs]),      np.array([0.15, 1.0, 0.0])),
            (np.array([R + pd * 0.90, -0.10, z_rcs]),      np.array([0.15, -1.0, 0.0])),
        ]
        for loc_pos, loc_dir in nozzle_specs:
            world_pos = rot_az @ loc_pos
            world_dir = rot_az @ loc_dir
            u, v, w = _frame_from_dir(world_dir)
            rot_n = np.column_stack([u, v, w])
            V, F = make_cylinder(0.048, 0.038, -0.04, 0.04, segs=noz_segs, center=world_pos, rot=rot_n)
            mc.add("Polyimide_gold", V, F)
            V, F = make_cylinder(0.034, 0.090, 0.04, 0.22, segs=noz_segs, cap0=True, cap1=False,
                                 center=world_pos, rot=rot_n)
            mc.add("Engine_graphite", V, F)
            V, F = make_ring_tube(0.078, 0.090, 0.205, 0.22, segs=noz_segs)
            V = V @ rot_n.T + world_pos
            mc.add("Engine_graphite", V, F)


# =============================================================================
# MODULE 4: S-BAND HIGH GAIN ANTENNA (4 PARABOLIC DISHES + DEPLOYED BOOM)
# =============================================================================
def build_antenna(mc: MeshCollector, hi_res: bool):
    az = math.radians(PARAMS["hga_mount_az_deg"])
    rot_az = _rot_z(az)
    R = PARAMS["hull_radius"]
    dish_r = PARAMS["hga_dish_r"]
    segs = 36 if hi_res else 18

    p_base = rot_az @ np.array([R - 0.10, 0.0, PARAMS["hga_mount_z"]])
    V, F = make_box((0.24, 0.22, 0.20), center=p_base, rot=rot_az)
    mc.add("Exposed_structure", V, F)

    p_elbow = rot_az @ np.array([R + 0.55, 0.08, -0.58])
    p_hub = rot_az @ np.array([R + 0.95, 0.14, -0.92])
    V, F = make_tube([p_base, p_elbow, p_hub], radius=0.038, segs=14 if hi_res else 8, cap=True)
    mc.add("Exposed_structure", V, F)

    p_brace = rot_az @ np.array([R - 0.25, 0.18, -0.25])
    V, F = make_tube([p_brace, p_elbow], radius=0.022, segs=10 if hi_res else 8, cap=True)
    mc.add("Exposed_structure", V, F)

    V, F = make_box((0.18, 0.18, 0.18), center=p_hub, rot=rot_az)
    mc.add("Exposed_structure", V, F)

    aim_dir = rot_az @ np.array([0.45, 0.15, -0.88])
    u, v, w = _frame_from_dir(aim_dir)
    rot_dish = np.column_stack([u, v, w])

    V, F = make_cylinder(0.06, 0.12, 0.06, 0.28, segs=16 if hi_res else 12, center=p_hub, rot=rot_dish)
    mc.add("Exposed_structure", V, F)

    dish_offset = dish_r * 1.12
    for k in range(4):
        ang_d = math.radians(45.0 + k * 90.0)
        local_off = np.array([dish_offset * math.cos(ang_d), dish_offset * math.sin(ang_d), 0.08])
        d_center = p_hub + rot_dish @ local_off
        V, F = make_tube([p_hub, d_center], radius=0.020, segs=10 if hi_res else 8, cap=True)
        mc.add("Exposed_structure", V, F)

        n_dr = 12 if hi_res else 6
        rs = np.linspace(0.04, dish_r, n_dr)
        zs = 0.14 * (rs / dish_r) ** 2
        V_d, F_d = make_revolve_shell(list(zip(rs, zs)), segs=segs, thickness=0.016, cap_ends=True)
        V_d = V_d @ rot_dish.T + d_center
        mc.add("Polyimide_gold", V_d, F_d)

        V_f, F_f = make_cylinder(0.018, 0.012, 0.0, 0.24, segs=10 if hi_res else 8, center=d_center, rot=rot_dish)
        mc.add("Exposed_structure", V_f, F_f)


# =============================================================================
# MODULE 5: APOLLO 13 SECTOR 4 DAMAGE, CONTINUOUS TORN RIM & DENSE INTERIOR
# =============================================================================
def build_damage(mc: MeshCollector, hi_res: bool):
    rng = np.random.default_rng(PARAMS["seed"])
    R = PARAMS["hull_radius"]
    Rt = PARAMS["tunnel_radius"]

    # --- 5A. Continuous Asymmetric Ragged Torn-Metal Lip Welded to Both Sides of Breach ---
    nz_lip = 44 if hi_res else 28
    z_lip = np.linspace(PARAMS["breach_z_min"] + 0.02, PARAMS["breach_z_max"] - 0.02, nz_lip)
    for side, base_w_deg, max_curl in [(-1, 3.8, 0.095), (1, 5.2, 0.195)]:
        nu = 5 if hi_res else 4
        P = np.zeros((nz_lip, nu, 3), dtype=np.float64)
        for iz, z in enumerate(z_lip):
            zn = (z - PARAMS["breach_z_min"]) / (PARAMS["breach_z_max"] - PARAMS["breach_z_min"])
            az_l, az_r = breach_edges_rad(z)
            a_edge = float(az_l if side < 0 else az_r)
            r_anchor = R + tear_peel_offset(z, a_edge)
            # Asymmetric organic tab modulation (frayed peaks and narrow pinches — never uniform brackets)
            mod = 0.45 + 0.55 * abs(math.sin(13.5 * zn + (0.4 if side < 0 else 1.9))) \
                  + 0.35 * math.sin(29.0 * zn + (1.1 if side < 0 else 0.2))
            mod = max(0.22, mod)
            # Occasional inward-bent tab vs outward-peeled tab
            curl_dir = 1.0 if (side > 0 or math.sin(11.0 * zn + 0.7) > -0.35) else -0.55
            for iu in range(nu):
                su = iu / (nu - 1)
                ang = a_edge - side * math.radians(base_w_deg * mod * su)
                rad = r_anchor + curl_dir * max_curl * mod * (su ** 1.6)
                z_pt = z + 0.022 * math.sin(17.0 * zn) * su
                P[iz, iu] = [rad * math.cos(ang), rad * math.sin(ang), z_pt]
        V, F = make_grid_shell(P, thickness=0.016, normal_dir=np.array([1.0, 0.0, 0.0]))
        mc.add("Damaged_interior", V, F)

    # --- 5B. Internal Horizontal Shelves & Twisted Transverse Ribs ---
    shelf_zs = [0.42, 1.62, 2.96, 4.08]
    for is_i, zs in enumerate(shelf_zs):
        nr, na = (9, 15) if hi_res else (6, 11)
        P = np.zeros((na, nr, 3), dtype=np.float64)
        for ia in range(na):
            a = math.radians(-28.0 + 56.0 * ia / (na - 1))
            for ir in range(nr):
                s = ir / (nr - 1)
                r_max = (R - 0.50) if (is_i == 1 and a > 0.0) else (R - 0.16)
                rr = Rt + 0.03 + (r_max - (Rt + 0.03)) * s
                warp = (0.10 if is_i == 2 else -0.09 if is_i == 1 else 0.03) * (s ** 1.6) * math.cos(2.5 * a)
                P[ia, ir] = [rr * math.cos(a), rr * math.sin(a), zs + warp]
        V, F = make_grid_shell(P, thickness=0.028, normal_dir=np.array([0.0, 0.0, 1.0]))
        mc.add("Damaged_interior", V, F)

    for z_rib, a0d, a1d, r_off in [(3.95, -28, 22, 1.78), (2.78, -28, 12, 1.72),
                                   (1.48, -27, 26, 1.76), (0.35, -24, 24, 1.80)]:
        a0r, a1r = math.radians(a0d), math.radians(a1d)
        n_k = 8 if hi_res else 6
        pts = []
        for k in range(n_k):
            s = k / float(n_k - 1)
            aa = a0r + (a1r - a0r) * s
            rr = r_off + 0.14 * math.sin(math.pi * s) * (1 if z_rib < 2.0 else -0.6)
            zz = z_rib + 0.10 * math.sin(4.0 * s)
            pts.append([rr * math.cos(aa), rr * math.sin(aa), zz])
        V, F = make_tube(pts, radius=0.024, segs=10 if hi_res else 6, cap=True)
        mc.add("Damaged_interior", V, F)

    # --- 5C. Upper Bay (z ~ 3.05..4.05 m): 3 Displaced/Tilted Fuel Cells ---
    fc_specs = [
        ((1.22, -0.30, 3.54), (0.56, 0.42, 0.58),   9.0, -13.0,  14.0),
        ((1.38,  0.22, 3.46), (0.54, 0.44, 0.56), -15.0,  19.0, -11.0),
        ((0.94,  0.02, 3.66), (0.46, 0.50, 0.52),   6.0,  -8.0,   6.0),
    ]
    for ctr, sz, rx, ry, rz in fc_specs:
        rot = _rot_euler(rx, ry, rz)
        V, F = make_box(sz, center=ctr, rot=rot)
        mc.add("Damaged_interior", V, F)
        V, F = make_box((sz[0] + 0.08, sz[1] + 0.06, 0.036),
                        center=np.array(ctr) + rot @ np.array([0, 0, -sz[2] * 0.52]), rot=rot)
        mc.add("Damaged_interior", V, F)

    # --- 5D. Mid Bay (z ~ 1.70..2.90 m): O2 Tank #1 (tilted) & O2 Tank #2 (blasted shell) ---
    sph_u = 32 if hi_res else 16
    sph_v = 20 if hi_res else 10

    o2_1_ctr = np.array([1.14, -0.26, 2.38])
    V, F = make_sphere(0.325, center=o2_1_ctr, u_segs=sph_u, v_segs=sph_v)
    mc.add("Damaged_interior", V, F)
    V, F = make_ring_tube(0.32, 0.37, o2_1_ctr[2] - 0.03, o2_1_ctr[2] + 0.03, segs=32 if hi_res else 20)
    V[:, 0] += o2_1_ctr[0]; V[:, 1] += o2_1_ctr[1]
    mc.add("Damaged_interior", V, F)

    o2_2_ctr = np.array([1.30, 0.24, 2.02])
    V, F = make_sphere(0.315, center=o2_2_ctr, u_segs=sph_u, v_segs=sph_v, theta_max=math.radians(115))
    V = (V - o2_2_ctr) @ _rot_euler(20, 45, -35).T + o2_2_ctr
    mc.add("Damaged_interior", V, F)

    # --- 5E. Lower Bay (z ~ 0.50..1.55 m): 2 Cryogenic H2 Tanks ---
    for h2_ctr in [(1.12, -0.24, 1.02), (1.16, 0.26, 0.94)]:
        V, F = make_sphere(0.345, center=h2_ctr, u_segs=sph_u, v_segs=sph_v)
        mc.add("Damaged_interior", V, F)

    # --- 5F. Dense Mid-Lower MLI Foil Shards & Protruding Right-Side Debris (AS13-59-8500) ---
    n_foil = 64 if hi_res else 42
    for k in range(n_foil):
        protrude = (k < 13)
        if protrude:
            az_c = math.radians(rng.uniform(21.0, 39.0))
            z_c = rng.uniform(0.55, 3.15)
            r_c = rng.uniform(1.88, 2.18)
            rad = rng.uniform(0.14, 0.28)
        else:
            az_c = math.radians(rng.uniform(-27.0, 31.0))
            # Slightly denser in mid-lower blast zone (z ~ 0.5..2.8) matching AS13-59-8500
            z_c = rng.uniform(0.42, 2.85) if (k % 3 != 0) else rng.uniform(2.85, 3.95)
            r_c = rng.uniform(1.30, 1.88)
            rad = rng.uniform(0.12, 0.26)
        base_pos = np.array([r_c * math.cos(az_c), r_c * math.sin(az_c), z_c])
        rot = _rot_euler(rng.uniform(-45, 45), rng.uniform(-45, 45), math.degrees(az_c) + rng.uniform(-50, 50))
        V, F = make_irregular_foil(base_pos, rot, rad, rng, n_rad=8 if hi_res else 6)
        mc.add("Damaged_interior", V, F)

    # --- 5G. Bent Cryogenic Plumbing & Wiring Conduits ---
    n_pipes = 24 if hi_res else 16
    for _ in range(n_pipes):
        z_s = rng.uniform(0.42, 3.85)
        z_e = np.clip(z_s + rng.uniform(-1.3, 1.3), 0.28, 4.12)
        a_s = math.radians(rng.uniform(-27.0, 27.0))
        a_e = math.radians(rng.uniform(-27.0, 33.0))
        r_s = rng.uniform(0.88, 1.72)
        r_e = rng.uniform(1.08, 1.98)
        p0 = np.array([r_s * math.cos(a_s), r_s * math.sin(a_s), z_s])
        p2 = np.array([r_e * math.cos(a_e), r_e * math.sin(a_e), z_e])
        p1 = 0.5 * (p0 + p2) + np.array([rng.uniform(0.08, 0.26), rng.uniform(-0.18, 0.18), rng.uniform(-0.18, 0.18)])
        V, F = make_tube([p0, p1, p2], radius=rng.uniform(0.016, 0.032), segs=10 if hi_res else 6, cap=True)
        mc.add("Damaged_interior", V, F)

    # --- 5H. Aft Heat Shield Blast Crease / Ragged Torn Blanket Flap Below Sector 4 ---
    nu_s, nv_s = (18, 7) if hi_res else (14, 5)
    P_scar = np.zeros((nu_s, nv_s, 3), dtype=np.float64)
    for iu in range(nu_s):
        s = iu / (nu_s - 1)
        a_c = math.radians(28.0 - 50.0 * s)
        r_c = 1.94 - 0.90 * s
        s_dome = np.clip((r_c - PARAMS["aft_dome_r_inner"]) / (PARAMS["aft_dome_r_outer"] - PARAMS["aft_dome_r_inner"]), 0.0, 1.0)
        z_dome = PARAMS["aft_dome_z_inner"] + (PARAMS["aft_dome_z_outer"] - PARAMS["aft_dome_z_inner"]) * (1.0 - (1.0 - s_dome) ** 2.15)
        for iv in range(nv_s):
            w_off = (iv / (nv_s - 1) - 0.5) * (0.34 - 0.14 * s)
            a_pt = a_c + w_off * 0.15
            buckle = -0.072 * math.sin(math.pi * iv / (nv_s - 1)) * (0.65 + 0.35 * math.sin(13.0 * s))
            P_scar[iu, iv] = [r_c * math.cos(a_pt), r_c * math.sin(a_pt), z_dome + buckle]
    V, F = make_grid_shell(P_scar, thickness=0.018)
    mc.add("Damaged_interior", V, F)


# =============================================================================
# FULL ASSEMBLY BUILDER
# =============================================================================
def build_service_module(damaged: bool = True, hi_res: bool = False):
    mc = MeshCollector()
    build_hull(mc, damaged=damaged, hi_res=hi_res)
    build_engine(mc, hi_res=hi_res)
    build_rcs(mc, hi_res=hi_res)
    build_antenna(mc, hi_res=hi_res)
    if damaged:
        build_damage(mc, hi_res=hi_res)
    return mc.finalize()


# =============================================================================
# SELF-AUDIT (SPEC CHECK, NORMAL CHECK, DEGENERATE/NAN/ISOLATED CHECK)
# =============================================================================
def audit_meshes(meshes, label="", max_tris=60000):
    all_v = []
    hull_v = []
    total_tris = 0
    nan_count = 0
    degen_count = 0
    isolated_count = 0
    damage_meshes = []

    print(f"\n=== AUDIT: {label} ===")
    for name, (V, F) in meshes.items():
        if "damage" in name.lower():
            damage_meshes.append(name)
        n_v, n_f = len(V), len(F)
        total_tris += n_f
        nan_c = int(np.isnan(V).sum() + np.isinf(V).sum())
        nan_count += nan_c
        used = np.unique(F)
        iso = n_v - len(used)
        isolated_count += iso

        a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
        cross = np.cross(b - a, c - a)
        area2 = np.linalg.norm(cross, axis=1)
        deg = int((area2 <= 1e-10).sum())
        degen_count += deg

        signed_vol = float(np.sum(np.einsum("ij,ij->i", a, cross)) / 6.0)
        mn, mx = V.min(0), V.max(0)
        all_v.append(V)
        if name in ("Aluminium_satin", "White_painted_radiator"):
            r_xy = np.hypot(V[:, 0], V[:, 1])
            mask = (V[:, 2] >= 0.20) & (V[:, 2] <= 3.85) & (r_xy <= 2.00)
            hull_v.append(V[mask])
        print(f"  {name:24s} | tris={n_f:6d} | Z=[{mn[2]:6.3f},{mx[2]:6.3f}] | "
              f"vol={signed_vol:8.3f} | nan={nan_c} degen={deg} iso={iso}")

    V_all = np.vstack(all_v)
    mn, mx = V_all.min(0), V_all.max(0)
    z_len = mx[2] - mn[2]

    V_hull = np.vstack(hull_v)
    dia_95 = 2.0 * float(np.percentile(np.hypot(V_hull[:, 0], V_hull[:, 1]), 95))

    print(f"  TOTAL TRIS       : {total_tris} (limit <= {max_tris}) -> {'OK' if total_tris <= max_tris else 'EXCEEDED!'}")
    print(f"  BBOX X           : [{mn[0]:.3f}, {mx[0]:.3f}] m (span {mx[0]-mn[0]:.3f} m)")
    print(f"  BBOX Y           : [{mn[1]:.3f}, {mx[1]:.3f}] m (span {mx[1]-mn[1]:.3f} m)")
    print(f"  BBOX Z           : [{mn[2]:.3f}, {mx[2]:.3f}] m (total length {z_len:.3f} m, SPEC 7.50 m +-5% -> {(z_len-7.5)/7.5*100:+.2f}%)")
    print(f"  HULL DIA (P95)   : {dia_95:.3f} m (SPEC 3.90 m +-3% -> {(dia_95-3.9)/3.9*100:+.2f}%)")
    print(f"  INTEGRITY        : NaN={nan_count}, degenerate={degen_count}, isolated={isolated_count}")
    print(f"  DAMAGE MESHES    : {damage_meshes}")
    return {
        "total_tris": total_tris,
        "z_len": z_len,
        "dia_95": dia_95,
        "bbox_min": mn.tolist(),
        "bbox_max": mx.tolist(),
        "damage_meshes": damage_meshes,
    }


# =============================================================================
# EXPORTERS: WAVEFRONT .OBJ AND NATIVE Z-UP GLTF 2.0 .GLB (PURE PYTHON)
# =============================================================================
def export_obj(meshes, path):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write("# Procedural Apollo 13 Service Module (Z-up, meters)\n")
        v_off = 1
        for name, (V, F) in meshes.items():
            f.write(f"o {name}\n")
            f.write(f"usemtl {name}\n")
            for v in V:
                f.write(f"v {v[0]:.6f} {v[1]:.6f} {v[2]:.6f}\n")
            for tri in F:
                f.write(f"f {tri[0]+v_off} {tri[1]+v_off} {tri[2]+v_off}\n")
            v_off += len(V)


def _compute_vertex_normals(V, F):
    N = np.zeros_like(V, dtype=np.float64)
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    fn = np.cross(b - a, c - a)
    np.add.at(N, F[:, 0], fn)
    np.add.at(N, F[:, 1], fn)
    np.add.at(N, F[:, 2], fn)
    ln = np.linalg.norm(N, axis=1, keepdims=True)
    ln[ln < 1e-12] = 1.0
    return (N / ln).astype(np.float32)


def export_glb(meshes, path):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bin_chunks = bytearray()
    buffer_views = []
    accessors = []
    gltf_meshes = []
    nodes = []
    materials = []
    mat_map = {}

    def append_bytes(data_bytes, target=None):
        while len(bin_chunks) % 4 != 0:
            bin_chunks.append(0)
        offset = len(bin_chunks)
        bin_chunks.extend(data_bytes)
        bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(data_bytes)}
        if target is not None:
            bv["target"] = target
        idx = len(buffer_views)
        buffer_views.append(bv)
        return idx

    for name, (V, F) in meshes.items():
        if name not in mat_map:
            mdef = MATERIALS.get(name, {"color": [0.6, 0.6, 0.6, 1.0], "metallic": 0.4, "roughness": 0.5})
            mat_map[name] = len(materials)
            materials.append({
                "name": name,
                "pbrMetallicRoughness": {
                    "baseColorFactor": mdef["color"],
                    "metallicFactor": mdef["metallic"],
                    "roughnessFactor": mdef["roughness"],
                },
                "doubleSided": False,
            })

        V32 = np.ascontiguousarray(V, dtype=np.float32)
        N32 = np.ascontiguousarray(_compute_vertex_normals(V, F), dtype=np.float32)
        I32 = np.ascontiguousarray(F.reshape(-1), dtype=np.uint32)

        bv_pos = append_bytes(V32.tobytes(), target=34962)
        bv_nrm = append_bytes(N32.tobytes(), target=34962)
        bv_idx = append_bytes(I32.tobytes(), target=34963)

        acc_pos = len(accessors)
        accessors.append({
            "bufferView": bv_pos,
            "componentType": 5126,
            "count": len(V32),
            "type": "VEC3",
            "min": [float(x) for x in V32.min(0)],
            "max": [float(x) for x in V32.max(0)],
        })
        acc_nrm = len(accessors)
        accessors.append({
            "bufferView": bv_nrm,
            "componentType": 5126,
            "count": len(N32),
            "type": "VEC3",
        })
        acc_idx = len(accessors)
        accessors.append({
            "bufferView": bv_idx,
            "componentType": 5125,
            "count": len(I32),
            "type": "SCALAR",
        })

        mesh_idx = len(gltf_meshes)
        gltf_meshes.append({
            "name": name,
            "primitives": [{
                "attributes": {"POSITION": acc_pos, "NORMAL": acc_nrm},
                "indices": acc_idx,
                "material": mat_map[name],
                "mode": 4,
            }],
        })
        nodes.append({"name": name, "mesh": mesh_idx})

    while len(bin_chunks) % 4 != 0:
        bin_chunks.append(0)

    gltf = {
        "asset": {"version": "2.0", "generator": "build_sm.py (pure Python Z-up)"},
        "scene": 0,
        "scenes": [{"name": "Apollo13_SM", "nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": gltf_meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_chunks)}],
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_chunks)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_chunks), 0x004E4942))
        f.write(bin_chunks)


def main():
    ap = argparse.ArgumentParser(description="Build procedural Apollo 13 Service Module meshes.")
    ap.add_argument("--out-dir", default="out_models", help="Output directory for GLB/OBJ files")
    ap.add_argument("--variants", nargs="+", default=["web_a13", "web_nom", "hi_a13"],
                    choices=["web_a13", "web_nom", "hi_a13"],
                    help="Which model variants to build")
    args = ap.parse_args()
    os.makedirs(args.out_dir, exist_ok=True)

    spec_map = {
        "web_a13": ("SM_Apollo13_web", True,  False, 60000),
        "web_nom": ("SM_Nominal_web",  False, False, 60000),
        "hi_a13":  ("SM_Apollo13_hi",  True,  True,  400000),
    }
    for v in args.variants:
        stem, dmg, hi, max_t = spec_map[v]
        meshes = build_service_module(damaged=dmg, hi_res=hi)
        audit_meshes(meshes, label=stem, max_tris=max_t)
        export_obj(meshes, os.path.join(args.out_dir, f"{stem}.obj"))
        export_glb(meshes, os.path.join(args.out_dir, f"{stem}.glb"))
        print(f"  Exported {stem}.obj & {stem}.glb")


if __name__ == "__main__":
    main()